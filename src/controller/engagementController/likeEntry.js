const { Like } = require("../../model/like")
const { incrementLikeCount } = require("../../services/likeCounterHelper")
const { addLikeNotification } = require("../../services/notificationWriteService")
const { runNotification } = require("../../services/notificationHelpers")
const { addReaction } = require("./reactionHelpers")

// For POST '/like'
const likeEntry = (req, res) => addReaction(req, res, {
    Model: Like,
    increment: incrementLikeCount,
    countField: "likeCount",
    afterCommit: (req, likeCount) => runNotification(() => addLikeNotification({
        recipientId: req.entry.authorId,
        actorId: req.userObj._id,
        journalId: req.journal._id,
        entryId: req.entry._id,
        actorCount: likeCount
    })),
    createdMessage: title => `You liked '${title}'`,
    duplicateMessage: title => `You have already liked '${title}'`
})

module.exports = { likeEntry }
