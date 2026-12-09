const { commentAuthor } = require("../../utils/publicProfileHelper")
const { retractComment } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { AUTHOR_POPULATE } = require("../../services/commentServices/commentAuthorService")
const { setCommentHidden } = require("../../services/commentServices/commentChangeService")
const { formatComment } = require("./commentFormatHelper")
const { commentRequest } = require("./commentRequestHelper")

// Message for visibility change.
const hideMessage = ({ nextHidden, parentHidden }) => {
    if (nextHidden) {
        return parentHidden
            ? "This reply is now hidden from readers"
            : "This comment and its replies are now hidden from readers"
    }

    return parentHidden
        ? "This reply is marked visible, but readers cannot see it while the original comment is hidden"
        : "This comment is visible to readers again"
}

// PATCH Comment visibility for the journal author only. The commenter cannot change visibility, unless they are also the journal author.
// Hiding a parent does not rewrite its replies.
const hideComment = async (req, res) => {
    const { comment, parentHidden } = await setCommentHidden(commentRequest(req), req.validatedBody.isHidden)

    // Showing it again restores nothing.
    if (comment.isHidden) {

        // Remove comment related notifications and Emit to users who have received notifications about this comment
        runNotification(() => retractComment(comment))
    }

    await comment.populate(AUTHOR_POPULATE)

    res.status(200).json({
        message: hideMessage({ nextHidden: comment.isHidden, parentHidden }),
        data: formatComment(comment, commentAuthor(comment.author), { includeModeration: true })
    })
}

module.exports = { hideComment }
