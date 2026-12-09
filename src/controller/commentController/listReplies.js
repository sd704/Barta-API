const { Comment } = require("../../model/comment")
const { blockedUserIds } = require("../../services/journalReaderContextHelper")
const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { commentAuthor } = require("../../utils/publicProfileHelper")
const { AUTHOR_POPULATE } = require("../../services/commentServices/commentAuthorService")
const { formatComment } = require("./commentFormatHelper")

// GET replies under a top-level comment. The same handler serves journal and entry routes.
const listReplies = async (req, res) => {
    if (req.comment.parentId) {
        return res.status(400).json({ message: "This comment is a reply and does not have its own reply thread" })
    }

    const { isAuthor } = req.journalAccess
    const { page, limit, skip } = req.pagination
    const blockedIds = isAuthor ? [] : await blockedUserIds(req.userObj._id) // DB: blocks involving this reader. Skipped for the author.
    const query = { parentId: req.comment._id } // Replies of this comment. parentId is enough to find them.


    if (!isAuthor) {
        query.isHidden = false
        if (blockedIds.length) {
            query.userId = { $nin: blockedIds }
        }
    }

    const [replies, total] = await Promise.all([
        Comment.find(query).sort({ createdAt: 1, _id: 1 }).skip(skip).limit(limit).populate(AUTHOR_POPULATE).lean(),
        Comment.countDocuments(query) // DB: total visible replies for pagination.
    ])

    res.status(200).json(paginatedResponse(
        total ? "Replies retrieved successfully" : "No replies yet",
        replies.map(reply => formatComment(
            reply,
            commentAuthor(reply.author),
            { includeModeration: isAuthor } // No replyCount. A reply is the bottom of the thread.
        )),
        total,
        page,
        limit
    ))
}

module.exports = { listReplies }
