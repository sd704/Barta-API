const mongoose = require("mongoose")
const { normalizeId } = require("../utils/objectId")
const { NOTIFICATION_FILTERS, DEFAULT_LIST_LIMIT, MAX_PAGE_LIMIT } = require("../utils/constant")
const { isPlainObject, rejectExtraFields } = require("../validation/common")

// Filter names on the notifications page. "all" and "unread" are not type lists, so they are added here.
const FILTER_NAMES = ["all", "unread", ...Object.keys(NOTIFICATION_FILTERS)]
const FILTER_MESSAGE = `filter must be one of: ${FILTER_NAMES.join(", ")}`

// The cursor is the updatedAt and _id of the last row on the previous page, as base64url "iso|id".
// We encode the cursor so it can be send in URL query.
// Buffer.from() accepts a string, and converts it to bytes. Then we convert the bytes to base64url string.
// toString() drops the milliseconds, but toISOString() includes them. So we use toISOString().
// base64url is URL-safe, unlike base64. It uses "-" and "_" instead of "+" and "/". It also drops the "=" padding.
const encodeCursor = (row) => Buffer.from(`${row.updatedAt.toISOString()}|${row._id}`).toString("base64url")

const decodeCursor = (value) => {
    if (typeof value !== "string" || !value) throw new Error("Invalid cursor")

    const [iso, rawId, extra] = Buffer.from(value, "base64url").toString("utf8").split("|")
    const updatedAt = new Date(iso)
    const id = normalizeId(rawId)
    if (extra !== undefined || !id || Number.isNaN(updatedAt.getTime())) throw new Error("Invalid cursor")

    return { updatedAt, _id: new mongoose.Types.ObjectId(id) }
}

// GET /api/notifications?filter=&before=&limit=
const validateNotificationListQuery = (req, res, next) => {
    try {
        const unknown = rejectExtraFields(req.query, ["filter", "before", "limit"])
        if (unknown) throw new Error(unknown)

        const filter = req.query.filter === undefined ? "all" : req.query.filter
        if (!FILTER_NAMES.includes(filter)) throw new Error(FILTER_MESSAGE)

        const limit = req.query.limit === undefined ? DEFAULT_LIST_LIMIT : Number(req.query.limit)
        if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) throw new Error(`limit must be between 1 and ${MAX_PAGE_LIMIT}`)

        const before = req.query.before === undefined ? null : decodeCursor(req.query.before)

        req.notificationQuery = { filter, limit, before }
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// GET /api/notifications/counts takes no query.
const validateNoQuery = (req, res, next) => {
    const unknown = rejectExtraFields(req.query, [])
    if (unknown) return res.status(400).json({ message: unknown })
    next()
}

// POST /api/notifications/read-all. No body, an empty object, or { filter }.
const validateReadAll = (req, res, next) => {
    try {
        if (req.body === undefined) {
            req.validatedBody = { filter: "all" }
            return next()
        }
        if (!isPlainObject(req.body)) throw new Error("Request body must be an object")

        const unknown = rejectExtraFields(req.body, ["filter"])
        if (unknown) throw new Error(unknown)

        const filter = req.body.filter === undefined ? "all" : req.body.filter
        if (!FILTER_NAMES.includes(filter)) throw new Error(FILTER_MESSAGE)

        req.validatedBody = { filter }
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = {
    FILTER_NAMES,
    encodeCursor,
    validateNotificationListQuery,
    validateNoQuery,
    validateReadAll
}