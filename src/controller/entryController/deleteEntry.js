const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Like } = require("../../model/like")
const { Bookmark } = require("../../model/bookmark")
const { Comment } = require("../../model/comment")
const { refreshJournalSummary } = require("../../services/journalSummaryService")
const { httpError } = require("../../utils/httpErrorHelper")
const { refreshEntryStats } = require("../../services/journalStatsHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { retract } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")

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

module.exports = { deleteEntry }
