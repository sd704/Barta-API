const { Comment } = require("../../model/comment")
const { notify } = require("../notificationWriteService")
const { dedupKeyFor } = require("../notificationHelpers")

// Tell the journal author about a new top-level comment.
const notifyNewComment = ({ comment, journalAuthorId, actorId }) => notify({
    type: comment.entryId ? "post_comment" : "journal_comment",
    recipientIds: [journalAuthorId],
    actorId,
    refs: { journalId: comment.journalId, entryId: comment.entryId, commentId: comment._id },
    dedupKey: dedupKeyFor.comment(comment._id)
})

// The original commenter and everyone else who replied in this thread. notify drops the replier and blocked pairs.
const notifyCommentReply = async ({ reply, actorId }) => {
    const parent = await Comment.findById(reply.parentId).select("userId").lean()
    if (!parent) return

    // Get distinct user IDs where parentId == parent._id.
    const repliers = await Comment.distinct("userId", { parentId: parent._id })

    // Emit notification to everyone in thread
    await notify({
        type: "comment_reply",
        recipientIds: [parent.userId, ...repliers],
        actorId,
        refs: {
            journalId: reply.journalId,
            entryId: reply.entryId,
            commentId: reply._id,
            parentCommentId: parent._id
        },
        dedupKey: dedupKeyFor.comment(reply._id)
    })
}

module.exports = {
    notifyNewComment,
    notifyCommentReply
}
