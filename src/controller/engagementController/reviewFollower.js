const { runNotification } = require("../../services/notificationHelpers")
const { reviewFollowRequest, notifyFollowReview } = require("../../services/engagementServices/followReviewService")

// PATCH /api/journals/:jid/followers/:uid. Author only.
// status active approves a pending follow. status rejected deletes a pending or active follow.
const reviewFollower = async (req, res) => {
    const journalId = req.journal._id
    const authorId = req.userObj._id
    const followerId = req.params.uid
    const decision = req.validatedBody.status

    if (authorId.equals(followerId)) {
        return res.status(400).json({ message: "You cannot review your own follow request" })
    }

    const result = await reviewFollowRequest({ journalId, authorId, followerId, decision })

    runNotification(() => notifyFollowReview({ journalId, authorId, followerId, action: result.action }))

    const messages = {
        approved: `${result.name} can now follow '${result.title}'`,
        rejected: `The follow request from ${result.name} was rejected`,
        removed: `${result.name} was removed from the followers of '${result.title}'`
    }

    res.status(200).json({ message: messages[result.action] })
}

module.exports = { reviewFollower }
