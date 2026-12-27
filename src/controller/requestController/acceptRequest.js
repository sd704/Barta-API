const { Connection } = require("../../model/connection")
const { notify, markAccepted } = require("../../services/notificationWriteService")
const { dedupKeyFor, runNotification } = require("../../services/notificationHelpers")
const { startPresenceBetween } = require("../../realtime/presence")
const { getUserAndTarget, formatResponse, populateUsers } = require("./requestHelpers")

const acceptRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // Check if connection request exists, if its "interested", updated to "accepted"
    const updated = await Connection.findOneAndUpdate(
        { senderId: targetUserId, receiverId: userId, status: "interested" },
        { status: "accepted" },
        { runValidators: true, returnDocument: "after" }
    )

    if (updated) {
        startPresenceBetween(userId, targetUserId) // in the background
        await populateUsers(updated)

        runNotification(async () => {

            // Mark request accepted in receiver's notification list
            await markAccepted({ recipientId: userId, dedupKey: dedupKeyFor.connectionRequest(targetUserId) })

            // Notify sender this request was accepted
            await notify({
                type: "connection_accepted",
                recipientIds: [targetUserId],
                actorId: userId,
                dedupKey: dedupKeyFor.connectionAccepted(userId)
            })
        })

        return res.status(200).json({ message: `Connection request accepted!`, data: formatResponse(updated) })
    }

    // If not updated, check if it was already accepted
    const existing = await Connection.findOne({ senderId: targetUserId, receiverId: userId, status: "accepted" })

    if (existing) {
        await populateUsers(existing)
        return res.status(409).json({ message: `Connection request already accepted!`, data: formatResponse(existing) })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

module.exports = { acceptRequest }
