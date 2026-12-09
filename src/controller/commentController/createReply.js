const { publicProfile } = require("../../utils/publicProfileHelper")
const { runNotification } = require("../../services/notificationHelpers")
const { addReply } = require("../../services/commentServices/commentWriteService")
const { notifyCommentReply } = require("../../services/commentServices/commentNotificationService")
const { formatComment } = require("./commentFormatHelper")
const { commentRequest } = require("./commentRequestHelper")

// POST a reply. The parent must be top-level.
const createReply = async (req, res) => {
    const { userId, journalId, entryId, commentId, isAuthor } = commentRequest(req)

    const createdComment = await addReply({
        userId,
        journalId,
        entryId,
        parentId: commentId, // The comment in the URL is the parent
        isAuthor,
        text: req.validatedBody.text
    })

    // The original commenter and everyone else who replied in this thread.
    runNotification(() => notifyCommentReply({ reply: createdComment, actorId: userId }))

    res.status(201).json({
        message: "Your reply was added",
        data: formatComment(createdComment, publicProfile(req.userObj), { includeModeration: isAuthor })
    })
}

module.exports = { createReply }
