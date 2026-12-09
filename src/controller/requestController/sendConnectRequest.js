const { Connection } = require("../../model/connection")
const { participantKey } = require("../../utils/participantKeyHelper")
const { notify } = require("../../services/notificationWriteService")
const { dedupKeyFor, runNotification } = require("../../services/notificationHelpers")
const { getUserAndTarget, formatResponse, populateUsers } = require("./requestHelpers")

const sendConnectRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)
    const participants = participantKey(userId, targetUserId)

    // Check if connection exists either way
    const existing = await Connection.findOne({ participants, status: { $in: ['accepted', 'interested'] } })

    if (existing) {
        await populateUsers(existing)
        return res.status(409).json({ message: `Connection already exists!`, data: formatResponse(existing) })
    }

    // Upsert is an atomic MongoDB operation that updates a document if it exists or inserts a new document if it doesn’t,
    // eliminating the need for separate existence checks and preventing race conditions.
    // We let ignored and rejected users to send request again. We update the old connection request (ignored/rejected)
    const connectionObj = await Connection.findOneAndUpdate(
        { participants },
        { $set: { senderId: userId, receiverId: targetUserId, status: 'interested' } },
        { returnDocument: "after", upsert: true, runValidators: true }
    )

    await populateUsers(connectionObj)

    // Notify receiver about this connection request. If the receiver has blocked the sender, the notification will not be sent.    
    runNotification(() => notify({
        type: "connection_request",
        recipientIds: [targetUserId],
        actorId: userId,
        dedupKey: dedupKeyFor.connectionRequest(userId)
    }))

    return res.status(200).json({ message: `Connection request sent successfully!`, data: formatResponse(connectionObj) })
}

module.exports = { sendConnectRequest }
