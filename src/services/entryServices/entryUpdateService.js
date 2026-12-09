const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { entryVisibilityForJournal, commentsAllowedForVisibility } = require("../../policy/journalRules")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { findChapterId, addChapter } = require("./entryChapterService")

// Updates an entry and the journal counters in one transaction.
// body is the validated request body. Returns { entry, previousVisibility }.
const updateEntryInJournal = async ({ journalId, entryId, authorId, body, currentVisibility }) => {
    let previousVisibility = currentVisibility

    const entry = await runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: journalId, authorId }).session(session)
        const entry = await Entry.findOne({ _id: entryId, authorId }).session(session)
        if (!journal || !entry) throw httpError(404, "Entry does not exist")

        const { chapterId, newChapter, ...updates } = body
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

    return { entry, previousVisibility }
}

module.exports = { updateEntryInJournal }
