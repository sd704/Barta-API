const { Comment } = require("../../model/comment")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { decrementCommentCount } = require("../commentCounterHelper")
const { assertReadableContext, loadCommentForChange } = require("./commentContextService")

// Every function here takes target = { userId, journalId, entryId, commentId, isAuthor }.
// entryId is undefined for a journal comment. isAuthor says whether the user is the journal author.

// Changes the text. Only the person who wrote the comment can do it. Returns the saved comment.
const editCommentText = async (target, text) => {
    return runInTransaction(async session => {
        const { comment, isAuthor, isCommenter, concealed, closedMessage } = await loadCommentForChange(target, session)

        // A hidden comment does not exist for anyone except the journal author, including the person who wrote it.
        if (concealed && !isAuthor) throw httpError(404, "Comment does not exist")
        if (closedMessage) throw httpError(403, closedMessage) // Comments turned off reject the edit for the commenter and the journal author.
        if (!isCommenter) throw httpError(403, "You can only edit your own comment")

        if (text === comment.text) throw httpError(400, "No changes were made to this comment")

        comment.text = text
        await comment.save({ session })
        return comment
    })
}

// Hides or shows a comment. Only the journal author can do it. Hiding a parent does not rewrite its replies.
// Returns { comment, parentHidden }.
const setCommentHidden = async (target, isHidden) => {
    return runInTransaction(async session => {
        const { comment, parentHidden, isAuthor, concealed } = await loadCommentForChange(target, session)

        // A hidden comment does not exist for anyone except the journal author, including the person who wrote it.
        if (concealed && !isAuthor) throw httpError(404, "Comment does not exist")
        if (!isAuthor) throw httpError(403, "Only the journal author can change comment visibility")

        if (isHidden === comment.isHidden) throw httpError(400, "No changes were made to this comment")

        comment.isHidden = isHidden
        await comment.save({ session })

        return { comment, parentHidden }
    })
}

// Deletes the comment for the commenter. A top-level delete also deletes replies and subtracts every deleted row from the comment count.
// Returns { deletedCount, isReply, comment: { _id, parentId } }.
const deleteCommentWithReplies = async (target) => {
    return runInTransaction(async session => {
        await assertReadableContext(target, session)

        const comment = await Comment.findOne({ _id: target.commentId, userId: target.userId }).session(session)

        if (!comment) throw httpError(403, "Only the comment author can delete this comment.")

        // Delete where id == comment._id or id == parent._id
        const deleted = await Comment.deleteMany({ $or: [{ _id: comment._id }, { parentId: comment._id }] }, { session })

        await decrementCommentCount(
            { journalId: comment.journalId, entryId: comment.entryId },
            deleted.deletedCount,
            session
        )

        return { deletedCount: deleted.deletedCount, isReply: Boolean(comment.parentId), comment: { _id: comment._id, parentId: comment.parentId } }
    })
}

module.exports = {
    editCommentText,
    setCommentHidden,
    deleteCommentWithReplies
}
