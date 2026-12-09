const { Like } = require("../../model/like")
const { decrementLikeCount } = require("../../services/likeCounterHelper")
const { removeLikeNotification } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { removeReaction } = require("./reactionHelpers")

// For DELETE '/like'
const unlikeEntry = (req, res) => removeReaction(req, res, {
    Model: Like,
    decrement: decrementLikeCount,
    countField: "likeCount",
    afterCommit: (req, likeCount) => runNotification(() => removeLikeNotification({
        recipientId: req.entry.authorId,
        actorId: req.userObj._id,
        entryId: req.entry._id,
        actorCount: likeCount
    })),
    removedMessage: title => `You removed your like from '${title}'`,
    missingMessage: title => `You have not liked '${title}'`
})

module.exports = { unlikeEntry }
