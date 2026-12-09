const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { entryVisibilityForJournal, commentsAllowedForVisibility } = require("../../policy/journalRules")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { findChapterId, addChapter } = require("./entryChapterService")

// Creates an entry and updates the journal counters, progress and chapters in one transaction.
// body is the validated request body. Returns the created entry.
const createEntryInJournal = async ({ journalId, authorId, body }) => {
    return runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: journalId, authorId }).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")

        const { chapterId, newChapter, progress, ...entryData } = body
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
            authorId,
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
}

module.exports = { createEntryInJournal }
