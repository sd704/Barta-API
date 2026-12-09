const { readNotificationPage } = require("../../services/notificationServices/notificationPageService")

// For GET "/api/notifications". Newest change first. 
const getNotifications = async (req, res) => {
    const recipientId = req.userObj._id // Logged in user
    const { filter, before } = req.notificationQuery // Clean values from validateNotificationListQuery
    const { limit } = req.pagination // From the pagination middleware

    const { data, unreadCount, nextCursor } = await readNotificationPage({ recipientId, filter, limit, before })

    res.status(200).json({ message: data.length ? "Notifications" : "You have no notifications", data, unreadCount, nextCursor })
}

module.exports = { getNotifications }
