const { Connection } = require("../../model/connection")
const { retract } = require("../../services/notificationRetractService")
const { dedupKeyFor, runNotification } = require("../../services/notificationHelpers")
const { getUserAndTarget, formatResponse2, populateUsers } = require("./requestHelpers")

const rejectRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    const deleted = await Connection.findOneAndDelete({ senderId: targetUserId, receiverId: userId, status: "interested" })

    if (deleted) {
        await populateUsers(deleted)

        // Delete the connection_request row in receivers notification list.
        runNotification(() => retract({ recipientId: userId, dedupKey: dedupKeyFor.connectionRequest(targetUserId) }))

        return res.status(200).json({ message: `Connection request rejected!`, data: formatResponse2(deleted, "rejected") })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

module.exports = { rejectRequest }
