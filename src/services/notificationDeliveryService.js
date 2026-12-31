const mongoose = require("mongoose")
const { Notification } = require("../model/notification")
const { User } = require("../model/user")
const { Journal } = require("../model/journal")
const { Entry } = require("../model/entry")
const { Comment } = require("../model/comment")
const { emitToUser } = require("../realtime/emitter")
const { asObjectId, uniqueIds, clip } = require("./notificationHelpers")
const { countMutualConnections } = require("./mutualConnectionHelper")
const { NOTIFICATION_ACTORS_SHOWN, NOTIFICATION_EXCERPT_MAX, NOTIFICATION_COMMENT_PREVIEW_MAX } = require("../utils/constant")

// Get a user's unread count
const countUnread = (recipientId) => {
    const recipient = asObjectId(recipientId)
    if (!recipient) {
        return Promise.resolve(0) // If no recipient, return 0
    }
    return Notification.countDocuments({ recipientId: recipient, readAt: null }) // Get count
}

// User object for UI
const actorCard = (user) => user ? ({
    _id: user._id,
    fullName: user.fullName,
    firstName: user.firstName,
    pfp: user.pfp ?? null
}) : null

// Query to return 'true' if cover != null and cover != empty string
const hasCover = { $and: [{ $ne: ["$cover", null] }, { $ne: ["$cover", ""] }] }

// Notification table only stores ids, so need to fetch related data and serialize them.
// Both REST fetch and Socket emits uses this
const serialize = async (rows, readerId) => {

    // Do nothing if no reader or notif row
    if (!readerId || !rows?.length) return []

    // Function to get latest likers for post_likes, max 5 users
    const shownIds = (row) => (row.actors || []).slice(0, NOTIFICATION_ACTORS_SHOWN)

    const actorIds = uniqueIds(rows.flatMap(row => [row.actorId, ...shownIds(row)])) // Get all required user IDs
    const journalIds = uniqueIds(rows.map(row => row.journalId)) // Get all required Journal IDs
    const entryIds = uniqueIds(rows.map(row => row.entryId)) // Get all required Entry IDs
    const commentIds = uniqueIds(rows.flatMap(row => [row.commentId, row.parentCommentId])) // Get all required Comment and Parent comment IDs

    const isRequest = (row) => row.type === "connection_request"
    const requesterIds = uniqueIds(rows.filter(isRequest).map(row => row.actorId)) // People who sent the reader a connection request

    // Load all
    const [users, journals, entries, comments, mutualCounts] = await Promise.all([
        actorIds.length ? User.find({ _id: { $in: actorIds } }).select("fullName firstName pfp").lean() : [], // Select data required for actorCard
        journalIds.length ? Journal.aggregate([
            { $match: { _id: { $in: journalIds.map(id => new mongoose.Types.ObjectId(id)) } } }, // Match the journals in journalIds
            { $project: { title: 1, hasCover } } // Get only title and hasCover (Boolean)
        ]) : [],
        entryIds.length ? Entry.aggregate([
            { $match: { _id: { $in: entryIds.map(id => new mongoose.Types.ObjectId(id)) } } }, // Match the entrys in entryIds
            { $project: { title: 1, preview: 1, hasCover } } // Get only title, preview and hasCover (Boolean)
        ]) : [],
        commentIds.length ? Comment.find({ _id: { $in: commentIds } }).select("text userId").lean() : [], // Match the comments in commentIds
        countMutualConnections(asObjectId(readerId), requesterIds.map(asObjectId))
    ])

    // Turn each result into a Map keyed by id, for instant lookup
    const usersById = new Map(users.map(user => [user._id.toString(), user]))
    const journalsById = new Map(journals.map(journal => [journal._id.toString(), journal]))
    const entriesById = new Map(entries.map(entry => [entry._id.toString(), entry]))
    const commentsById = new Map(comments.map(comment => [comment._id.toString(), comment]))

    // Comment object for UI
    const commentCard = (id) => {
        const comment = id ? commentsById.get(id.toString()) : null
        return comment ? {
            _id: comment._id,
            text: clip(comment.text, NOTIFICATION_COMMENT_PREVIEW_MAX),
            isYours: comment.userId.equals(readerId) // Is this readers own comment?
        } : null
    }

    // Build a output object for each row
    return rows.map(row => {
        const journal = row.journalId ? journalsById.get(row.journalId.toString()) : null // Journal related to this row
        const entry = row.entryId ? entriesById.get(row.entryId.toString()) : null // Entry related to this row

        return {
            _id: row._id,
            type: row.type, // Notif type
            isRead: Boolean(row.readAt),
            accepted: Boolean(row.accepted),
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            actor: actorCard(row.actorId ? usersById.get(row.actorId.toString()) : null),
            actors: shownIds(row) // Limit actors shown
                .map(id => actorCard(usersById.get(id.toString()))) // Get object for those actors
                .filter(Boolean),
            actorCount: row.actorCount || 0,
            mutualCount: isRequest(row) ? (mutualCounts.get(row.actorId?.toString()) ?? 0) : null, // Connections shared with the person who sent the request
            journal: journal ? { _id: journal._id, title: journal.title, hasCover: Boolean(journal.hasCover) } : null,
            entry: entry ? { _id: entry._id, title: entry.title, excerpt: clip(entry.preview, NOTIFICATION_EXCERPT_MAX), hasCover: Boolean(entry.hasCover) } : null,
            comment: commentCard(row.commentId),
            parentComment: commentCard(row.parentCommentId),
            change: row.change ? { from: row.change.from, to: row.change.to, access: row.change.access } : null,
            journalTitle: row.journalTitle || null,
            authorName: row.authorName || null
        }
    })
}

// The DB write has already succeeded. A failed emit leaves the row in place for the next fetch.
const pushRow = async (recipientId, event, row) => {
    try {
        const [notification] = await serialize([row], recipientId)
        const unreadCount = await countUnread(recipientId)

        // Emit to recipient a new notification and unreadCount
        emitToUser(recipientId, event, { notification, unreadCount })
    } catch (err) {
        console.error("NOTIFICATION_PUSH_FAILED", err)
    }
}

// Deletes every row matching the filter and tells each recipient which ids went away.
// The filter must not be empty: an empty object would match the whole collection.
const retract = async (filter) => {

    // Filter missing or empty check
    if (!filter || typeof filter !== "object" || Array.isArray(filter) || Object.keys(filter).length === 0) {
        throw new Error("Notification retract needs a filter")
    }

    // Load id and recipientId of stale rows
    const rows = await Notification.find(filter).select("_id recipientId").lean()
    if (!rows.length) return { deletedCount: 0 }

    const deleted = await Notification.deleteMany({ _id: { $in: rows.map(row => row._id) } }) // Delete the stale rows

    const byRecipient = new Map() // To group all removed row ids by their recipients 

    for (const row of rows) {
        const recipientKey = row.recipientId.toString()
        const ids = byRecipient.get(recipientKey) || []
        ids.push(row._id)
        byRecipient.set(recipientKey, ids) // Each recipient holds array of row ids
    }

    for (const [recipientId, ids] of byRecipient) {
        try {
            const unreadCount = await countUnread(recipientId) // Get recipients unread count

            // Emit to recipient the removed notification row ids
            emitToUser(recipientId, "notification:remove", { ids, unreadCount })
        } catch (err) {
            console.error("NOTIFICATION_PUSH_FAILED", err)
        }
    }

    // return deleted row count
    return { deletedCount: deleted.deletedCount }
}

module.exports = { countUnread, serialize, pushRow, retract }