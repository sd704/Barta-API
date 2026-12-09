const { Notification } = require("../../model/notification")
const { serialize, countUnread } = require("../notificationDeliveryService")
const { dropStale } = require("../notificationAccessService")
const { encodeCursor } = require("../../utils/cursorHelper")
const { filterQuery } = require("./notificationFilterService")

// Rows after the cursor (cursor pagination), newest change first.
const pageQuery = (recipientId, filter, before) => {
    const query = { recipientId, ...filterQuery(filter) }
    if (before) {
        query.$or = [
            { updatedAt: { $lt: before.updatedAt } }, // old row's updatedAt is less than the cursor's updatedAt
            { updatedAt: before.updatedAt, _id: { $lt: before._id } } // If updatedAt is the same, compare _id
        ]
    }
    return query
}

// Stale rows are dropped as they are read, so a page can come back short. A few more DB reads can fill it.
const READ_ROUNDS = 3 // Max reads for a single page

// One page of notifications, newest change first. before is the cursor of the last row of the previous page.
// Returns { data, unreadCount, nextCursor }. nextCursor is null when there is nothing more to read.
const readNotificationPage = async ({ recipientId, filter, limit, before }) => {
    const visible = [] // To store valid rows
    let cursor = before // The cursor is the last row of the previous page.
    let hasMore = true // Check if extra rows exist, row after 'limit', which means there is another page.

    // Read DB for READ_ROUNDS times or page full
    for (let round = 0; round < READ_ROUNDS && visible.length < limit && hasMore; round++) {

        // limit + 1 -> One extra row tells whether there is another page.
        const rows = await Notification.find(pageQuery(recipientId, filter, cursor)).sort({ updatedAt: -1, _id: -1 }).limit(limit + 1).lean()
        const batch = rows.slice(0, limit)
        hasMore = (rows.length > limit)

        // If the batch is empty, there are no more rows to read. Stop reading.
        if (!batch.length) break

        const last = batch[batch.length - 1]
        cursor = { updatedAt: last.updatedAt, _id: last._id } // Update cursor
        visible.push(...await dropStale(batch, recipientId)) // Drop stale rows, keep valid ones
    }

    const page = visible.slice(0, limit) // Trim to limit
    let nextCursor = null // Stays null if no more rows

    if (visible.length > limit) {
        // If there are more valid rows than the limit, set nextCursor to the last row of the page.
        nextCursor = encodeCursor(page[page.length - 1])
    } else if (hasMore && cursor) {
        // If there are more rows in the DB but not enough valid rows to fill the page, set nextCursor to the last row read.
        nextCursor = encodeCursor(cursor)
    }

    const [data, unreadCount] = await Promise.all([
        serialize(page, recipientId), // Notification table only stores ids, so need to fetch related data and serialize them.
        countUnread(recipientId)] // Get user's unread count
    )

    return { data, unreadCount, nextCursor }
}

module.exports = { readNotificationPage }
