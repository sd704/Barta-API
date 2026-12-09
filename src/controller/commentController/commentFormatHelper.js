// Comment shape for list, get, create, reply, and update
const formatComment = (comment, author, options = {}) => ({
    _id: comment._id,
    journalId: comment.journalId,
    entryId: comment.entryId, // null on journal level comment
    parentId: comment.parentId, // null on top level comment. Replies point to top level comment
    text: comment.text,
    author, // publicProfile or "Deleted User" if user deleted
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    ...(options.includeModeration ? { isHidden: comment.isHidden } : {}), // for hidden comment, only visible to Journal Author
    ...(options.hiddenByParent !== undefined ? { hiddenByParent: options.hiddenByParent } : {}), // In DB, the reply visibility can stay visible while parent is hidden
    ...(options.replyCount !== undefined ? { replyCount: options.replyCount } : {}) // Omitted on replies
})

module.exports = { formatComment }
