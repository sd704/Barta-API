const { retractComment } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { deleteCommentWithReplies } = require("../../services/commentServices/commentChangeService")
const { commentRequest } = require("./commentRequestHelper")

// DELETE Comment for the commenter. A top-level delete also deletes replies and subtracts every deleted row from entry.commentCount.
const deleteComment = async (req, res) => {
    const result = await deleteCommentWithReplies(commentRequest(req))

    // Remove comment related notifications and Emit to users who have received notifications about this comment
    runNotification(() => retractComment(result.comment))

    const message = result.deletedCount > 1
        ? "Your comment and its replies were deleted"
        : result.isReply ? "Your reply was deleted" : "Your comment was deleted"

    res.status(200).json({ message, data: { deletedCount: result.deletedCount } })
}

module.exports = { deleteComment }
