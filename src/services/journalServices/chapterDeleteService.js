const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Comment } = require("../../model/comment")
const { Like } = require("../../model/like")
const { Bookmark } = require("../../model/bookmark")
const { refreshEntryStats } = require("../journalStatsHelper")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")

// Deletes a chapter, its entries and everything on those entries in one transaction. Returns the deleted entry ids.
const deleteChapterWithEntries = async ({ journalId, chapterId, authorId }) => {

    // session groups several writes into a single transaction, and rolls them back if the transaction aborts
    return runInTransaction(async session => {

        // .session(session) -> read inside the transaction
        const journal = await Journal.findOne({ _id: journalId, authorId }).session(session)
        const chapter = journal?.chapters.id(chapterId)
        if (!chapter) throw httpError(404, "Chapter does not exist") // throw will abort this transaction

        const entries = await Entry.find({ journalId, chapterId }).select("_id").session(session).lean()
        const entryIds = entries.map(entry => entry._id)

        // Cleanup before Chapter deletion, one operation at a time. A transaction does not support parallel operations on its session.
        await Like.deleteMany({ entryId: { $in: entryIds } }).session(session) // Delete Likes where entryId in entryIds
        await Bookmark.deleteMany({ entryId: { $in: entryIds } }).session(session) // Delete Bookmark where entryId in entryIds
        await Comment.deleteMany({ entryId: { $in: entryIds } }).session(session) // Delete Comment where entryId in entryIds
        await Entry.deleteMany({ journalId, chapterId }).session(session) // Delete Entries where jid and cid match

        chapter.deleteOne() // Delete Chapter

        // Delete gaps by sorting then assign index+1 as order
        journal.chapters.sort((a, b) => a.order - b.order).forEach((item, index) => { item.order = index + 1 })

        // entryCount, milestoneCount, latestEntry are Journal data which need to be updated everytime entries change
        await refreshEntryStats(journal, session)
        await journal.save({ session }) // session keeps it in the transaction
        return entryIds
    })
}

module.exports = { deleteChapterWithEntries }
