const { NOTIFICATION_FILTERS } = require("../utils/constant")
const { decodeCursor } = require("../utils/cursorHelper")
const { isPlainObject } = require("./commonValidation")

// Filter names on the notifications page. "all" and "unread" are not type lists, so they are added here.
const FILTER_NAMES = ["all", "unread", ...Object.keys(NOTIFICATION_FILTERS)]
const FILTER_MESSAGE = `filter must be one of: ${FILTER_NAMES.join(", ")}`

// filter=&before= of the notifications list. limit is handled by the pagination middleware. Unknown query fields are ignored. Returns { filter, before }.
const parseNotificationListQuery = (query) => {
    const filter = query.filter === undefined ? "all" : query.filter
    if (!FILTER_NAMES.includes(filter)) throw new Error(FILTER_MESSAGE)

    const before = query.before === undefined ? null : decodeCursor(query.before)

    return { filter, before }
}

// Read-all body. No body, an empty object, or { filter }. Other fields are ignored. Returns { filter }.
const parseReadAllBody = (body) => {
    if (body === undefined) return { filter: "all" }
    if (!isPlainObject(body)) throw new Error("Request body must be an object")

    const filter = body.filter === undefined ? "all" : body.filter
    if (!FILTER_NAMES.includes(filter)) throw new Error(FILTER_MESSAGE)

    return { filter }
}

module.exports = {
    parseNotificationListQuery,
    parseReadAllBody
}
