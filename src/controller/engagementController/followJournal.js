const { addFollowGroupNotification } = require("../../services/notificationWriteService")
const { runNotification } = require("../../services/notificationHelpers")
const { startFollowing, findFollowStatus } = require("../../services/engagementServices/followService")

// For POST "/api/journals/:jid/follow"
const followJournal = async (req, res) => {
    const followerId = req.userObj._id
    const journalId = req.journal._id

    let result

    try {
        result = await startFollowing({ followerId, journalId })
    } catch (error) {

        // 11000 is for Duplicate unique key in Mongo DB
        if (error.code === 11000) {
            const existingStatus = await findFollowStatus(followerId, journalId)
            const title = req.journal.title

            if (existingStatus === "pending") {
                return res.status(409).json({
                    message: `Your request to follow '${title}' is already awaiting approval`,
                    data: { journalId, status: "pending", statusLabel: "Pending approval" }
                })
            }

            return res.status(409).json({
                message: `You are already following '${title}'`,
                data: { journalId, status: "active", statusLabel: "Following" }
            })
        }

        throw error
    }

    const message = result.status === "active"
        ? `You are now following '${result.title}'`
        : `Your request to follow '${result.title}' is awaiting the author's approval`

    // Notify the journal author that someone followed or requested to follow their journal.
    // Public, friends, and subscribed journals share one followed row. Anything else shares one request row.
    runNotification(() => addFollowGroupNotification({
        type: result.status === "active" ? "journey_followed" : "follow_request",
        recipientId: result.authorId,
        actorId: followerId,
        journalId
    }))

    res.status(201).json({
        message,
        data: {
            journalId,
            status: result.status,
            statusLabel: result.status === "pending" ? "Pending approval" : "Following"
        }
    })
}

module.exports = { followJournal }
