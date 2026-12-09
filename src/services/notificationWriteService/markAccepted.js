const { Notification } = require("../../model/notification")
const { asObjectId } = require("../notificationHelpers")
const { pushRow } = require("../notificationDeliveryService")

// Accepting a friend request keeps the receiver's row and sets accepted to true, so the UI shows "Accepted".
const markAccepted = async ({ recipientId, dedupKey }) => {
    const row = await Notification.findOneAndUpdate(
        { recipientId: asObjectId(recipientId), dedupKey },
        { $set: { accepted: true } },
        {
            returnDocument: "after", // Return the updated doc
            timestamps: true // update updatedAt, so the change shows as recent
        }
    )
    if (!row) return null

    // Emit user the updated notification, the UI should update old row to accepted
    await pushRow(recipientId, "notification:update", row)
    return row // Return the updated row.
}

module.exports = {
    markAccepted
}
