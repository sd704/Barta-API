const { Connection } = require("../../model/connection")
const { retract } = require("../../services/notificationRetractService")
const { dedupKeyFor, runNotification } = require("../../services/notificationHelpers")
const { getUserAndTarget, formatResponse2, populateUsers } = require("./requestHelpers")

const withdrawRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    const deleted = await Connection.findOneAndDelete({ senderId: userId, receiverId: targetUserId, status: "interested" })

    if (deleted) {

        // Even though the document is deleted from DB, the returned object is still a full Mongoose document in memory. So populate works fine.
        await populateUsers(deleted)

        // Delete the connection_request row in receivers notification list.
        runNotification(() => retract({ recipientId: targetUserId, dedupKey: dedupKeyFor.connectionRequest(userId) }))

        return res.status(200).json({ message: `Connection request withdrawn!`, data: formatResponse2(deleted, "withdraw") })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

module.exports = { withdrawRequest }
