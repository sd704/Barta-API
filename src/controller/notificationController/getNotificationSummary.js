const { buildWeeklySummary } = require("../../services/notificationServices/notificationSummaryService")

// For GET "/api/notifications/summary". Summary for this week for UI sidebar. Unread messages come from the chat list.
const getNotificationSummary = async (req, res) => {
    const data = await buildWeeklySummary(req.userObj._id) // Logged in user

    res.status(200).json({ message: "Notification summary", data })
}

module.exports = { getNotificationSummary }
