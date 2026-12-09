const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Follow } = require("../../model/follow")
const { Comment } = require("../../model/comment")
const { Like } = require("../../model/like")
const { Bookmark } = require("../../model/bookmark")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { notifyJournalDeleted } = require("../notificationWriteService")
const { retract } = require("../notificationRetractService")

// Deletes the journal with its entries, likes, bookmarks, comments and follows in one transaction.
// Returns the ids of the active followers, captured before the delete, so the caller can notify them.
const deleteJournalWithData = async ({ journalId, authorId }) => {

    // To capture existing followers before deleting, so we can notify them. Reset on each try, because a retry runs the work again.
    let followerIds = []

    await runInTransaction(async session => {
        followerIds = []
        const followers = await Follow.find({ journalId, status: "active" }).select("followerId").session(session).lean()
        followerIds = followers.map(follow => follow.followerId)

        const entries = await Entry.find({ journalId }, { _id: 1 }, { session }).lean() // We only need the ids
        const entryIds = entries.map(entry => entry._id)

        // Full Cleanup, one operation at a time. A transaction does not support parallel operations on its session.
        await Like.deleteMany({ entryId: { $in: entryIds } }, { session })
        await Bookmark.deleteMany({ entryId: { $in: entryIds } }, { session })
        await Comment.deleteMany({ journalId }, { session })
        await Follow.deleteMany({ journalId }, { session })
        await Entry.deleteMany({ journalId }, { session })

        const deleted = await Journal.deleteOne({ _id: journalId, authorId }, { session })
        if (!deleted.deletedCount) throw httpError(404, "Journal does not exist")
    })

    return followerIds
}

// After the delete is committed. The title and the author's name are copied, because the notice does not point at the deleted journal.
const notifyJournalRemoval = async ({ journalId, authorId, journalTitle, authorName, followerIds }) => {

    // Rows that pointed at this journal go first, so the deletion notice is the one row left.
    await retract({ journalId })

    await notifyJournalDeleted({ journalId, authorId, journalTitle, authorName, followerIds })
}

module.exports = {
    deleteJournalWithData,
    notifyJournalRemoval
}
