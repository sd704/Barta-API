const { Journal } = require("../model/journal")
const { Entry } = require("../model/entry")
const { Like } = require("../model/like")
const { Bookmark } = require("../model/bookmark")
const { Comment } = require("../model/comment")
const { refreshJournalSummary } = require("../services/journalSummaryService")
const { entryVisibilityForJournal, commentsAllowedForVisibility } = require("../policy/journalRules")
const { readableEntryVisibilities } = require("../policy/journalAccessPolicy")
const { paginatedResponse } = require("../utils/apiResponse")
const { httpError } = require("../utils/httpError")
const { refreshEntryStats } = require("../services/journalStats")
const { runInTransaction } = require("../utils/transaction")
const { notifyJournalFollowersOfEntry } = require("../services/notificationWriteService")
const { retract } = require("../services/notificationRetractService")
const { runNotification } = require("../services/notificationHelpers")

// The chapter id, if the chapter belongs to this journal
const findChapterId = (journal, chapterId) => {
    const chapter = journal.chapters.id(chapterId)
    if (!chapter) throw httpError(400, "Selected chapter does not belong to this journal")
    return chapter._id
}

// Adds a chapter at the end and returns its id. The journal is saved by the caller.
const addChapter = (journal, title) => {
    const nextOrder = journal.chapters.length ? Math.max(...journal.chapters.map(item => item.order)) + 1 : 1
    journal.chapters.push({ title, order: nextOrder })
    return journal.chapters[journal.chapters.length - 1]._id
}

// For GET "/api/journals/:jid/entries"
const getEntries = async (req, res) => {
    const { page, limit, skip } = req.pagination
    const query = { journalId: req.journal._id }
    const visibility = readableEntryVisibilities(req.journalAccess)

    if (visibility) {
        query.visibility = { $in: visibility }
    }

    const [entries, total] = await Promise.all([
        Entry.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Entry.countDocuments(query)
    ])

    res.status(200).json(paginatedResponse(
        "Journal entries retrieved successfully",
        entries,
        total,
        page,
        limit
    ))
}

// For GET "/api/entries/:eid"
// No DB call as loadEntryJournal already fetched this entry
const getEntry = async (req, res) => { res.status(200).json({ message: "Entry retrieved successfully", data: req.entry }) }

// For POST "/api/journals/:jid/entries", Journal Author only
const createEntry = async (req, res) => {
    const createdEntry = await runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: req.journal._id, authorId: req.userObj._id }).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")

        const { chapterId, newChapter, progress, ...entryData } = req.validatedBody
        entryData.visibility = entryVisibilityForJournal(journal.visibility, entryData.visibility)
        const commentsAllowed = commentsAllowedForVisibility(entryData.visibility, entryData.commentsAllowed)

        if (commentsAllowed === undefined) {
            delete entryData.commentsAllowed // Public and other non-private entries keep the schema default when omitted.
        } else {
            entryData.commentsAllowed = commentsAllowed // Private stores false.
        }

        // chapterId intentionally takes priority over newChapter.
        const selectedChapterId = chapterId ? findChapterId(journal, chapterId) : addChapter(journal, newChapter)

        const [entry] = await Entry.create([{
            ...entryData,
            journalId: journal._id,
            authorId: req.userObj._id,
            chapterId: selectedChapterId
        }], { session })

        journal.entryCount += 1
        if (entry.type === "milestone") {
            journal.milestoneCount += 1
        }

        journal.lastEntryAt = new Date()

        if (progress !== undefined) {
            journal.progress = progress
            journal.endedAt = progress === 100 ? new Date() : null
        }

        await journal.save({ session }) // milestoneCount, progress, lastEntryAt need to be updated in Journal
        return entry
    })

    // Notify the followers of this Journal that a new entry was added.
    runNotification(() => notifyJournalFollowersOfEntry(createdEntry._id))

    await refreshJournalSummary(req.journal._id) // After commit. A failed transaction throws before this line. A summary failure keeps the old summary.
    res.status(201).json({ message: "Entry created successfully", data: createdEntry })
}

// For PATCH "/api/entries/:eid", Journal Author only
const updateEntry = async (req, res) => {
    let previousVisibility = req.entry.visibility

    const updatedEntry = await runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: req.journal._id, authorId: req.userObj._id }).session(session)
        const entry = await Entry.findOne({ _id: req.entry._id, authorId: req.userObj._id }).session(session)
        if (!journal || !entry) throw httpError(404, "Entry does not exist")

        const { chapterId, newChapter, ...updates } = req.validatedBody
        if (updates.visibility !== undefined) {
            updates.visibility = entryVisibilityForJournal(journal.visibility, updates.visibility)
        }

        const nextVisibility = updates.visibility === undefined ? entry.visibility : updates.visibility
        const commentsAllowed = commentsAllowedForVisibility(nextVisibility, updates.commentsAllowed)

        if (commentsAllowed === undefined) {
            delete updates.commentsAllowed
        } else {
            updates.commentsAllowed = commentsAllowed // Changing an entry to private turns comments off.
        }

        if (chapterId) {
            entry.chapterId = findChapterId(journal, chapterId)
        } else if (newChapter) {
            entry.chapterId = addChapter(journal, newChapter)
        }

        const wasMilestone = (entry.type === "milestone")
        previousVisibility = entry.visibility

        Object.assign(entry, updates)
        await entry.save({ session })

        const isMilestone = (entry.type === "milestone")
        if (!wasMilestone && isMilestone) {
            journal.milestoneCount += 1
        } else if (wasMilestone && !isMilestone) {
            journal.milestoneCount = Math.max(0, journal.milestoneCount - 1)
        }

        journal.lastEntryAt = new Date()
        await journal.save({ session })
        return entry
    })

    // If visibility change changes access, update followers.
    // Followers who can read it now, and never had it, are told once. Followers who lost access are handled when they read the list.
    if (updatedEntry.visibility !== previousVisibility) {
        runNotification(() => notifyJournalFollowersOfEntry(updatedEntry._id))
    }

    await refreshJournalSummary(req.journal._id) // After commit. A failed transaction throws before this line. A summary failure keeps the old summary.
    res.status(200).json({ message: "Entry updated successfully", data: updatedEntry })
}

// For DELETE "/api/entries/:eid", Journal Author only
const deleteEntry = async (req, res) => {
    await runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: req.journal._id, authorId: req.userObj._id }).session(session)
        const entry = await Entry.findOne({ _id: req.entry._id, authorId: req.userObj._id }).session(session)
        if (!journal || !entry) throw httpError(404, "Entry does not exist")

        // One operation at a time. A transaction does not support parallel operations on its session.
        await Like.deleteMany({ entryId: entry._id }, { session })
        await Bookmark.deleteMany({ entryId: entry._id }, { session })
        await Comment.deleteMany({ entryId: entry._id }, { session })
        await Entry.deleteOne({ _id: entry._id }, { session })

        await refreshEntryStats(journal, session)
        await journal.save({ session })
    })

    // Remove all notifications related to this entry and emit to users who have notifications about this entry
    runNotification(() => retract({ entryId: req.entry._id }))

    await refreshJournalSummary(req.journal._id) // After commit. A failed transaction throws before this line. A summary failure keeps the old summary.
    res.status(200).json({ message: "Entry and all associated interactions deleted successfully" })
}

module.exports = {
    getEntries,
    getEntry,
    createEntry,
    updateEntry,
    deleteEntry
}