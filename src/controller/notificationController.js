const { Notification } = require("../model/notification")
const { Connection } = require("../model/connection")
const { Journal } = require("../model/journal")
const { Entry } = require("../model/entry")
const { Follow } = require("../model/follow")
const { User } = require("../model/user")
const { serialize, countUnread } = require("../services/notificationDeliveryService")
const { dropStale } = require("../services/notificationAccessService")
const { blockedUserIds } = require("../services/journalReaderContext")
const { emitToUser } = require("../realtime/emitter")
const { encodeCursor } = require("../middleware/notificationValidation")
const { NOTIFICATION_FILTERS } = require("../utils/constant")

// Mongo query for notification filter. "all" adds nothing, "unread" is unread rows of any type.
const filterQuery = (filter) => {

    // Unread
    if (filter === "unread") return { readAt: null }

    // Filter by notification type.
    if (NOTIFICATION_FILTERS[filter]) return { type: { $in: NOTIFICATION_FILTERS[filter] } }

    // All
    return {}
}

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

// For GET "/api/notifications". Newest change first. 
const getNotifications = async (req, res) => {
    const recipientId = req.userObj._id // Logged in user
    const { filter, limit, before } = req.notificationQuery // Clean values from validateNotificationListQuery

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

    res.status(200).json({ message: data.length ? "Notifications" : "You have no notifications", data, unreadCount, nextCursor })
}

// Monday 00:00 of this week, in the server's timezone.
const startOfWeek = () => {
    const date = new Date() // Current date and time

    // getDay() is 0 for Sunday, 6 for Saturday. We want Monday as 0, Sunday as 6. So we add 6 and mod 7.
    const daysSinceMonday = (date.getDay() + 6) % 7
    date.setHours(0, 0, 0, 0) // Set time
    date.setDate(date.getDate() - daysSinceMonday) // Set date to Monday
    return date
}

const SUMMARY_PEOPLE = 5 // Max faces shown in new connections list
const SUMMARY_REPLIES = 3 // Max recent replies shown
const MAX_ROWS = 10 // Max notif rows to load. We drop stale rows, then read top 3.

// For GET "/api/notifications/summary". Summary for this week for UI sidebar. Unread messages come from the chat list.
const getNotificationSummary = async (req, res) => {
    const userId = req.userObj._id // Logged in user
    const weekStart = startOfWeek() // Monday 00:00 of this week
    const hiddenIds = await blockedUserIds(userId) // Blocks hide people in either direction.

    // Connections accepted this week. updatedAt is when the request was accepted.
    const connections = await Connection.find({
        $or: [{ senderId: userId }, { receiverId: userId }],
        status: "accepted",
        updatedAt: { $gte: weekStart } // Connections made from Monday 00:00
    }).sort({ updatedAt: -1 }).select("senderId receiverId").lean()

    const friendIds = connections
        .map(connection => connection.senderId.equals(userId) ? connection.receiverId : connection.senderId) // Get friend ID
        .filter(id => !hiddenIds.some(hidden => hidden.equals(id))) // Removed Blocked users

    const ownJournals = await Journal.find({ authorId: userId }).select("_id title").lean()
    const ownJournalIds = ownJournals.map(journal => journal._id)

    const [people, newFollowers, entriesByJournal, replyRows] = await Promise.all([

        // 5 friends profile data
        friendIds.length ?
            User.find({ _id: { $in: friendIds.slice(0, SUMMARY_PEOPLE) } })
                .select("fullName firstName pfp").lean()
            : [],

        // New followers this week.
        ownJournalIds.length ? Follow.countDocuments({
            journalId: { $in: ownJournalIds },
            status: "active",
            updatedAt: { $gte: weekStart }, // A follow approved this week counts too, so updatedAt, not createdAt.
            followerId: { $nin: hiddenIds }
        }) : 0,

        //  Most active Journal. Output: [{ _id: journalId, count, lastEntryAt }]
        ownJournalIds.length ? Entry.aggregate([
            // Entries created this week
            { $match: { journalId: { $in: ownJournalIds }, createdAt: { $gte: weekStart } } },
            // Group by journal, count entries ($sum: 1 -> add 1 for each), lastEntryAt is the latest entry date for that journal.
            { $group: { _id: "$journalId", count: { $sum: 1 }, lastEntryAt: { $max: "$createdAt" } } },
            { $sort: { count: -1, lastEntryAt: -1 } }, // Sort by count descending, then lastEntryAt descending.
            { $limit: 1 }
        ]) : [],

        // For 3 most recent comment replies to the user's posts. Output: [{ _id, entryId, commentId, replyId, updatedAt }]
        Notification.find({ recipientId: userId, type: "comment_reply" }).sort({ updatedAt: -1, _id: -1 }).limit(MAX_ROWS).lean()
    ])

    // Keep the order the friendships were accepted in.
    const peopleById = new Map(people.map(person => [person._id.toString(), person])) // Map for instant lookup by id
    const connectionsThisWeek = friendIds.slice(0, SUMMARY_PEOPLE) // Recent 5 friend IDs
        .map(id => peopleById.get(id.toString())) // Get profile data
        .filter(Boolean) // Remove undefined
        .map(person => ({ _id: person._id, fullName: person.fullName, firstName: person.firstName, pfp: person.pfp ?? null })) // Keep only the fields needed for the summary

    const top = entriesByJournal[0] // Entry.aggregate() returned array of 1 item because of limit(1)
    const topJournal = top ? ownJournals.find(journal => journal._id.equals(top._id)) : null // Journal id and title

    const validReplies = await dropStale(replyRows, userId) // Drop stale rows, keep valid ones
    const visibleReplies = validReplies.slice(0, SUMMARY_REPLIES)
    const recentReplies = await serialize(visibleReplies, userId)

    res.status(200).json({
        message: "Notification summary",
        data: {
            weekStart,
            newConnections: { count: friendIds.length, people: connectionsThisWeek },
            newFollowers,
            mostActiveJourney: topJournal ? { _id: topJournal._id, title: topJournal.title, entryCount: top.count } : null,
            recentReplies
        }
    })
}

// For GET "/api/notifications/counts". Get total and unread count  
const getNotificationCounts = async (req, res) => {
    const recipientId = req.userObj._id

    // Output: [{ _id: type, total, unread }]. A type with no rows has no entry and counts as 0.
    const byType = await Notification.aggregate([
        { $match: { recipientId } },
        {
            $group: {
                _id: "$type", // Group by type
                total: { $sum: 1 }, // Total count of notifications of this type
                unread: { $sum: { $cond: [{ $eq: ["$readAt", null] }, 1, 0] } } // Add '1' when readAt is null, else add '0'
            }
        }
    ])

    // Calculate total and unread for given 'types' array
    const sum = (types) => byType.reduce((acc, row) => {
        if (types && !types.includes(row._id)) return acc
        return { total: acc.total + row.total, unread: acc.unread + row.unread }
    }, { total: 0, unread: 0 })

    const all = sum(null) // null would skip if(types) check, so returns sum of all types
    const counts = {
        all,
        unread: { total: all.unread, unread: all.unread },
        ...Object.fromEntries( // fromEntries() converts an array of [key, value] pairs into an object.
            Object.entries(NOTIFICATION_FILTERS) // Convert object to array of [key, value] pairs, so we can map() over it.
                .map(([name, types]) => [name, sum(types)]) // Get total and unread for each filter type. Each type can have multiple notification types. 
        )
    }

    res.status(200).json({ message: "Notification counts", data: { unreadCount: all.unread, counts } })
}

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

module.exports = {
    getNotifications,
    getNotificationSummary,
    getNotificationCounts,
    markNotificationRead,
    markAllNotificationsRead
}