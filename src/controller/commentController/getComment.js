const { Comment } = require("../../model/comment")
const { blockedUserIds } = require("../../services/journalReaderContextHelper")
const { commentAuthor } = require("../../utils/publicProfileHelper")
const { AUTHOR_POPULATE } = require("../../services/commentServices/commentAuthorService")
const { formatComment } = require("./commentFormatHelper")

// GET specific journal comment or entry comment. requireVisibleComment already ran for non-authors.
const getComment = async (req, res) => {
    const { isAuthor } = req.journalAccess
    const comment = req.comment
    let hiddenByParent = false

    // If Journal Author and comment is a reply, get parent comments's isHidden flag
    if (isAuthor && comment.parentId) {
        const parent = await Comment.findById(comment.parentId).select("isHidden").lean()
        hiddenByParent = Boolean(parent?.isHidden)
    }

    const replyQuery = { parentId: comment._id } // To check for existing replies

    // Regular User
    if (!isAuthor) {
        replyQuery.isHidden = false // only get visible comments
        const blockedIds = await blockedUserIds(req.userObj._id) // DB: blocks involving this reader.
        if (blockedIds.length) replyQuery.userId = { $nin: blockedIds }
    }

    // Check existing reply count. If its a reply, the count is undefined
    const [, replyCount] = await Promise.all([
        comment.populate(AUTHOR_POPULATE), // Populate comment with commenter data      
        comment.parentId ? Promise.resolve(undefined) : Comment.countDocuments(replyQuery)
    ])

    res.status(200).json({
        message: "Comment retrieved successfully",
        data: formatComment(comment, commentAuthor(comment.author), {
            includeModeration: isAuthor,
            hiddenByParent: isAuthor ? hiddenByParent : undefined,
            replyCount
        })
    })
}

module.exports = { getComment }
