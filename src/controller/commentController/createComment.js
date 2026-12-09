const { publicProfile } = require("../../utils/publicProfileHelper")
const { runNotification } = require("../../services/notificationHelpers")
const { addComment } = require("../../services/commentServices/commentWriteService")
const { notifyNewComment } = require("../../services/commentServices/commentNotificationService")
const { formatComment } = require("./commentFormatHelper")

// POST a top-level journal or entry comment. parentId is always null. Replies use createReply.
const createComment = async (req, res) => {
    const createdComment = await addComment({
        userId: req.userObj._id,
        journalId: req.journal._id,
        entryId: req.entry ? req.entry._id : undefined,
        text: req.validatedBody.text
    })

    // Emit notification to Author
    runNotification(() => notifyNewComment({
        comment: createdComment,
        journalAuthorId: req.journal.authorId,
        actorId: req.userObj._id
    }))

    res.status(201).json({
        message: "Your comment was added",
        data: formatComment(createdComment, publicProfile(req.userObj), {
            includeModeration: req.journalAccess.isAuthor,
            replyCount: 0
        })
    })
}

module.exports = { createComment }
