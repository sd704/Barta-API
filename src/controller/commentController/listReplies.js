const { cursorResponse } = require("../../utils/apiResponseHelper")
const { commentAuthor } = require("../../utils/publicProfileHelper")
const { listRepliesPage } = require("../../services/commentServices/commentListService")
const { formatComment } = require("./commentFormatHelper")

// GET replies under a top-level comment. The same handler serves journal and entry routes.
const listReplies = async (req, res) => {
    if (req.comment.parentId) {
        return res.status(400).json({ message: "This comment is a reply and does not have its own reply thread" })
    }

    const { isAuthor } = req.journalAccess
    const { replies, nextCursor, total } = await listRepliesPage({
        comment: req.comment,
        viewerId: req.userObj._id,
        isAuthor,
        ...req.list,
        limit: req.pagination.limit
    })

    res.status(200).json(cursorResponse(
        total === 0 ? "No replies yet" : "Replies retrieved successfully", // total is only counted for the first page
        replies.map(reply => formatComment(
            reply,
            commentAuthor(reply.author),
            { includeModeration: isAuthor } // No replyCount. A reply is the bottom of the thread.
        )),
        nextCursor,
        { total }
    ))
}

module.exports = { listReplies }
