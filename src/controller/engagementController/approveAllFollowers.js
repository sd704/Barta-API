const { runNotification } = require("../../services/notificationHelpers")
const { approveAllRequests, notifyAllApproved } = require("../../services/engagementServices/followReviewService")

// PATCH /api/journals/:jid/approveAll. Author only, no body. Approves every pending follow of the journal.
const approveAllFollowers = async (req, res) => {
    const journalId = req.journal._id
    const authorId = req.userObj._id

    const followerIds = await approveAllRequests({ journalId, authorId })
    const approvedCount = followerIds.length

    if (approvedCount) {
        runNotification(() => notifyAllApproved({ journalId, authorId, followerIds }))
    }

    const message = !approvedCount ? "No pending follow requests"
        : approvedCount === 1 ? "1 follow request was approved"
            : `${approvedCount} follow requests were approved`

    res.status(200).json({ message, data: { approvedCount } })
}

module.exports = { approveAllFollowers }
