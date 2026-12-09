const { parseNotificationListQuery, parseReadAllBody } = require("../validation/notificationValidation")

// GET /api/notifications?filter=&before=&limit=. filter and before are checked here, limit comes from the pagination middleware.
const validateNotificationListQuery = (req, res, next) => {
    try {
        req.notificationQuery = parseNotificationListQuery(req.query)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// POST /api/notifications/read-all. No body, an empty object, or { filter }.
const validateReadAll = (req, res, next) => {
    try {
        req.validatedBody = parseReadAllBody(req.body)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = {
    validateNotificationListQuery,
    validateReadAll
}
