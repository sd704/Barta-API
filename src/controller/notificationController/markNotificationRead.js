const { Notification } = require("../../model/notification")
const { countUnread } = require("../../services/notificationDeliveryService")
const { emitToUser } = require("../../realtime/emitter")

// For PATCH "/api/notifications/:nid/read". 
const markNotificationRead = async (req, res) => {
    const recipientId = req.userObj._id

    // Someone else's id gets the same 404 as a missing one.
    const row = await Notification.findOne({ _id: req.params.nid, recipientId }).lean()
    if (!row) return res.status(404).json({ message: "Notification not found" })

    let readAt = row.readAt
    if (!readAt) {
        const updated = await Notification.findOneAndUpdate(
            { _id: row._id, recipientId, readAt: null }, // Match Row
            { $set: { readAt: new Date() } }, // Update readAt
            { returnDocument: "after", timestamps: false } // Get row after update, don't change updatedAt
        ).lean()
        readAt = updated?.readAt ?? new Date()
    }

    const unreadCount = await countUnread(recipientId) // Get unread count

    // If row was unread, emit to user, required for updating Notification UI in multi tabs.
    if (!row.readAt) {
        emitToUser(recipientId, "notification:read", { ids: [row._id], all: false, filter: null, unreadCount })
    }

    res.status(200).json({ message: "Notification marked as read", data: { _id: row._id, isRead: true, readAt, unreadCount } })
}

module.exports = { markNotificationRead }
