const { commentAuthor } = require("../../utils/publicProfileHelper")
const { AUTHOR_POPULATE } = require("../../services/commentServices/commentAuthorService")
const { editCommentText } = require("../../services/commentServices/commentChangeService")
const { formatComment } = require("./commentFormatHelper")
const { commentRequest } = require("./commentRequestHelper")

// PATCH Comment text for the person who wrote the comment. The journal author uses the hide route for visibility.
const updateComment = async (req, res) => {
    const comment = await editCommentText(commentRequest(req), req.validatedBody.text)

    await comment.populate(AUTHOR_POPULATE)

    res.status(200).json({
        message: "Your comment was updated",
        data: formatComment(comment, commentAuthor(comment.author), { includeModeration: req.journalAccess.isAuthor })
    })
}

module.exports = { updateComment }
