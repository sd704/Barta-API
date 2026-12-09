const { Notification } = require("../../model/notification")
const { countUnread } = require("../../services/notificationDeliveryService")
const { emitToUser } = require("../../realtime/emitter")
const { filterQuery } = require("../../services/notificationServices/notificationFilterService")

// For POST "/api/notifications/read-all". Mark all read based on filters.
const markAllNotificationsRead = async (req, res) => {
    const recipientId = req.userObj._id
    const { filter } = req.validatedBody
    const typeQuery = filter === "unread" ? {} : filterQuery(filter)

    const result = await Notification.updateMany(
        { recipientId, readAt: null, ...typeQuery },
        { $set: { readAt: new Date() } },
        { timestamps: false }
    )

    const unreadCount = await countUnread(recipientId)

    // Emit to user, rows under filter are all marked read.
    if (result.modifiedCount) {
        emitToUser(recipientId, "notification:read", { ids: null, all: true, filter, unreadCount })
    }

    res.status(200).json({
        message: result.modifiedCount ? "Notifications marked as read" : "No unread notifications",
        data: { modifiedCount: result.modifiedCount, unreadCount }
    })
}

module.exports = { markAllNotificationsRead }
