const { NOTIFICATION_FILTERS } = require("../../utils/constant")

// Mongo query for notification filter. "all" adds nothing, "unread" is unread rows of any type.
const filterQuery = (filter) => {

    // Unread
    if (filter === "unread") return { readAt: null }

    // Filter by notification type.
    if (NOTIFICATION_FILTERS[filter]) return { type: { $in: NOTIFICATION_FILTERS[filter] } }

    // All
    return {}
}

module.exports = { filterQuery }
