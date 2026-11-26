const express = require("express")
const { tokenAuth } = require("../middleware/tokenAuth")
const { validateIds } = require("../validation/common")
const { validateNotificationListQuery, validateNoQuery, validateReadAll } = require("../middleware/notificationValidation")
const { validateNoFields } = require("../middleware/engagementValidation")
const { getNotifications, getNotificationSummary, getNotificationCounts, markNotificationRead, markAllNotificationsRead } = require("../controller/notificationController")
const notificationRouter = express.Router()

// Get notifications
notificationRouter.get("/api/notifications",
    tokenAuth, validateNotificationListQuery, getNotifications)

// Get total and unread count    
notificationRouter.get("/api/notifications/counts",
    tokenAuth, validateNoQuery, getNotificationCounts)

// Summary for this week for UI sidebar
notificationRouter.get("/api/notifications/summary",
    tokenAuth, validateNoQuery, getNotificationSummary)

// Mark as read for all notifications under a filter.
notificationRouter.post("/api/notifications/read-all",
    tokenAuth, validateReadAll, markAllNotificationsRead)

// Mark a single notification as read    
notificationRouter.patch("/api/notifications/:nid/read",
    tokenAuth, validateIds("nid"), validateNoFields, markNotificationRead)

module.exports = notificationRouter