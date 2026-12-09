const { commentsClosedMessage } = require("../../policy/journalRules")
const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { commentAuthor } = require("../../utils/publicProfileHelper")
const { listCommentsPage } = require("../../services/commentServices/commentListService")
const { formatComment } = require("./commentFormatHelper")

// GET journal comments and GET entry comments. Both routers call this.
const listComments = async (req, res) => {
    const { isAuthor } = req.journalAccess
    const { page, limit, skip } = req.pagination

    const { comments, total, countByParent } = await listCommentsPage({
        journalId: req.journal._id,
        entryId: req.entry ? req.entry._id : null,
        viewerId: req.userObj._id,
        isAuthor,
        skip,
        limit
    })

    // Friends, selected, and subscribed readers only reach this list after the access middleware.
    // Private journals and entries stay readable by the author, but the composer stays closed.
    const commentsOpen = !commentsClosedMessage(req.journal, req.entry)

    let message = "Comments retrieved successfully"
    if (!total && commentsOpen) message = "No comments yet"
    if (!total && !commentsOpen) message = "Comments are turned off"
    if (total && !commentsOpen) message = "Existing comments are shown, and new comments are turned off"

    res.status(200).json(paginatedResponse(
        message,
        comments.map(comment => formatComment(
            comment,
            commentAuthor(comment.author),
            { includeModeration: isAuthor, replyCount: countByParent.get(comment._id.toString()) || 0 }
        )),
        total,
        page,
        limit,
        { commentsOpen }
    ))
}

module.exports = { listComments }
