const { Notification } = require("../../model/notification")
const { Connection } = require("../../model/connection")
const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Follow } = require("../../model/follow")
const { User } = require("../../model/user")
const { serialize } = require("../notificationDeliveryService")
const { dropStale } = require("../notificationAccessService")
const { blockedUserIds } = require("../journalReaderContextHelper")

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

// Summary for this week for UI sidebar. Unread messages come from the chat list.
const buildWeeklySummary = async (userId) => {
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

    return {
        weekStart,
        newConnections: { count: friendIds.length, people: connectionsThisWeek },
        newFollowers,
        mostActiveJourney: topJournal ? { _id: topJournal._id, title: topJournal.title, entryCount: top.count } : null,
        recentReplies
    }
}

module.exports = { buildWeeklySummary }
