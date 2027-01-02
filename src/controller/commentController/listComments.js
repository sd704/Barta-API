const { commentsClosedMessage } = require("../../policy/journalRules")
const { cursorResponse } = require("../../utils/apiResponseHelper")
const { commentAuthor } = require("../../utils/publicProfileHelper")
const { listCommentsPage } = require("../../services/commentServices/commentListService")
const { formatComment } = require("./commentFormatHelper")

// GET journal comments and GET entry comments. Both routers call this.
const listComments = async (req, res) => {
    const { isAuthor } = req.journalAccess

    const { comments, nextCursor, total, totalReplies, countByParent } = await listCommentsPage({
        journalId: req.journal._id,
        entryId: req.entry ? req.entry._id : null,
        viewerId: req.userObj._id,
        isAuthor,
        ...req.list,
        limit: req.pagination.limit
    })

    // Friends, selected, and subscribed readers only reach this list after the access middleware.
    // Private journals and entries stay readable by the author, but the composer stays closed.
    const commentsOpen = !commentsClosedMessage(req.journal, req.entry)

    const none = total === 0 // total is only counted for the first page
    let message = "Comments retrieved successfully"
    if (none && commentsOpen) message = "No comments yet"
    if (none && !commentsOpen) message = "Comments are turned off"
    if (!none && !commentsOpen) message = "Existing comments are shown, and new comments are turned off"

    res.status(200).json(cursorResponse(
        message,
        comments.map(comment => formatComment(
            comment,
            commentAuthor(comment.author),
            { includeModeration: isAuthor, replyCount: countByParent.get(comment._id.toString()) || 0 }
        )),
        nextCursor,
        { total, totalReplies, commentsOpen }
    ))
}

module.exports = { listComments }
