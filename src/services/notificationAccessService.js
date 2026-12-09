const mongoose = require("mongoose")
const { User } = require("../model/user")
const { Journal } = require("../model/journal")
const { Entry } = require("../model/entry")
const { Comment } = require("../model/comment")
const { Follow } = require("../model/follow")
const { Subscription } = require("../model/subscription")
const { Connection } = require("../model/connection")
const { BlockList } = require("../model/blocklist")
const { canReadJournal, canReadEntry } = require("../policy/journalAccessPolicy")
const { participantKey } = require("../utils/participantKeyHelper")
const { asId, asObjectId, uniqueIds, runNotification } = require("./notificationHelpers")
const { retract } = require("./notificationDeliveryService")

// Types whose recipient is a reader, not the journal owner. They must have full access to the journal, and to the entry if there is one.
// A thread participant may have lost access since they commented. The other types go to the owner or a connection.
const CONTENT_ACCESS_TYPES = new Set(["journey_entry", "journey_completed", "comment_reply", "follow_approved"]) // Set gives a fast '.has(type)' check

// Rows about the reader's access to a journal. The read-time access check skips them.
const ACCESS_NOTICE_TYPES = new Set(["follow_removed", "journal_access_changed"])

// Announce New Journal to active paid subscribers
const ANNOUNCEMENT_TYPES = new Set(["journal_created"])

// Block users don't receive any notification from blocker and vice-versa
const dropBlocked = async (actorId, recipientIds) => {
    if (!actorId || !recipientIds.length) {
        return recipientIds
    }

    const keys = recipientIds.map(id => participantKey(actorId, id)) // key for each recipient
    const blocks = await BlockList.find({ participants: { $in: keys } }).select("participants").lean() // Block Check
    const blocked = new Set(blocks.map(block => block.participants)) // valid blocked keys
    return recipientIds.filter(id => !blocked.has(participantKey(actorId, id))) // Filter out blocked ones
}

// Preview and teaser readers are left out. The journal owner always passes.
const dropWithoutAccess = async (type, recipientIds, refs) => {

    // !CONTENT_ACCESS_TYPES.has(type) means notif for owner
    if (!CONTENT_ACCESS_TYPES.has(type) || !recipientIds.length) {
        return recipientIds
    }

    // Load Journal
    const journal = refs.journalId ? await Journal.findById(refs.journalId).select("authorId visibility").lean() : null
    if (!journal) return []

    // Load Entry
    const entry = refs.entryId ? await Entry.findById(refs.entryId).select("visibility").lean() : null
    if (refs.entryId && !entry) return []

    const recipientObjectIds = recipientIds.map(id => new mongoose.Types.ObjectId(id)) // User IDs
    const authorKeys = recipientIds.map(id => participantKey(id, journal.authorId)) // key pair to check connection and blocks

    const [follows, subscriptions, friends, blocks] = await Promise.all([
        Follow.find({ journalId: journal._id, followerId: { $in: recipientObjectIds }, status: "active" }).select("followerId").lean(), // List active followers
        Subscription.find({ authorId: journal.authorId, subscriberId: { $in: recipientObjectIds } }).select("subscriberId").lean(), // Users subscriber to this author
        Connection.find({ participants: { $in: authorKeys }, status: "accepted" }).select("participants").lean(), // Friends
        BlockList.find({ participants: { $in: authorKeys } }).select("participants").lean() // Blocks
    ])

    const followerIds = new Set(follows.map(follow => follow.followerId.toString()))
    const subscriberIds = new Set(subscriptions.map(subscription => subscription.subscriberId.toString()))
    const relationships = {
        friends: new Set(friends.map(connection => connection.participants)),
        blocked: new Set(blocks.map(block => block.participants))
    }
    const journalId = journal._id.toString()
    const authorId = journal.authorId.toString()

    // Return array of recipient IDs after access checks using canReadEntry/canReadJournal
    return recipientIds.filter(id => {
        const followedIds = new Set(followerIds.has(id) ? [journalId] : []) // Journals this user follows, need as Set for canReadEntry/canReadJournal
        const subscribedAuthorIds = new Set(subscriberIds.has(id) ? [authorId] : []) // Authors this user has subscribed to
        if (entry) {
            return canReadEntry(entry, journal, id, relationships, followedIds, subscribedAuthorIds) // Returns boolean true/false
        }
        return canReadJournal(journal, id, relationships, followedIds, subscribedAuthorIds) // Returns boolean true/false
    })
}

// Who may receive a new row: not the actor, not a deleted account, not a blocked pair, and only readers with access.
const allowedRecipients = async ({ type, recipientIds, actorId, refs }) => {
    const actor = asId(actorId) // Get clean ID
    let ids = uniqueIds(recipientIds) // Unique array of recipient IDs

    if (actor) {
        ids = ids.filter(id => id !== actor) // Nobody is notified about their own action.
    }

    if (!ids.length) return []

    // A comment stays after its author deletes their account, so a reply can point at someone who is gone.
    const existing = await User.find({ _id: { $in: ids } }).select("_id").lean() // Get valid Users
    ids = existing.map(user => user._id.toString())

    ids = await dropBlocked(actor, ids) // Drop Blocked people
    return dropWithoutAccess(type, ids, refs) // Drop people who don't have access
}

// Rows the reader can no longer see: the journal, entry, or comment is gone or hidden, the actor is gone or blocked,
// or the reader lost access because a visibility changed or a friendship ended.
// Returns the rows that are still fine and deletes the rest in the background.
const dropStale = async (rows, readerId) => {
    const reader = asObjectId(readerId) // Notification receiver ID
    if (!reader || !rows?.length) return []

    const journalIds = uniqueIds(rows.map(row => row.journalId)) // Get all unique Journal IDs in all notif rows
    const entryIds = uniqueIds(rows.map(row => row.entryId)) // Get all unique Entry IDs in all notif rows
    const commentIds = uniqueIds(rows.flatMap(row => [row.commentId, row.parentCommentId])) // Get all unique Comment IDs (including parent comment) in all notif rows
    const actorIds = uniqueIds(rows.filter(row => row.type !== "post_likes").map(row => row.actorId)) // post_likes has many actors, so ignore

    // Load everything
    const [journals, entries, comments, actors] = await Promise.all([
        journalIds.length ? Journal.find({ _id: { $in: journalIds } }).select("authorId visibility").lean() : [],
        entryIds.length ? Entry.find({ _id: { $in: entryIds } }).select("journalId visibility").lean() : [],
        commentIds.length ? Comment.find({ _id: { $in: commentIds } }).select("isHidden parentId").lean() : [],
        actorIds.length ? User.find({ _id: { $in: actorIds } }).select("_id").lean() : []
    ])

    const requestedCommentIds = new Set(commentIds)

    // Get parentIds that might be in fetched docs but not in commentIds
    const parentIds = uniqueIds(comments.map(comment => comment.parentId)).filter(id => !requestedCommentIds.has(id))

    // Load the missing Parent Comments
    const parents = parentIds.length ? await Comment.find({ _id: { $in: parentIds } }).select("isHidden parentId").lean() : []

    // Create Maps for instant lookups
    const journalsById = new Map(journals.map(journal => [journal._id.toString(), journal]))
    const entriesById = new Map(entries.map(entry => [entry._id.toString(), entry]))
    const commentsById = new Map([...comments, ...parents].map(comment => [comment._id.toString(), comment]))
    const actorExists = new Set(actors.map(user => user._id.toString()))

    // every actor and every journal author id (excluding reader)
    const otherIds = uniqueIds([...actorIds, ...journals.map(journal => journal.authorId)]).filter(id => !reader.equals(id))
    const keys = otherIds.map(id => participantKey(reader, id)) // Key reader + every actor/journal author
    const otherUserJournals = journals.filter(journal => !journal.authorId.equals(reader)) // Journals not owned by the reader
    const otherUserJournalIds = otherUserJournals.map(journal => journal._id)
    const otherJournalAuthorIds = otherUserJournals.map(journal => journal.authorId)

    // Relationships with every actor and every journal author
    const [blocks, friends, follows, subscriptions] = await Promise.all([
        keys.length ? BlockList.find({ participants: { $in: keys } }).select("participants").lean() : [],
        keys.length ? Connection.find({ participants: { $in: keys }, status: "accepted" }).select("participants").lean() : [],
        otherUserJournals.length ? Follow.find({ followerId: reader, journalId: { $in: otherUserJournalIds }, status: "active" }).select("journalId").lean() : [],
        otherUserJournals.length ? Subscription.find({ subscriberId: reader, authorId: { $in: otherJournalAuthorIds } }).select("authorId").lean() : []
    ])

    // The access policy's expected shape -> Sets of pair keys
    const relationships = {
        blocked: new Set(blocks.map(block => block.participants)),
        friends: new Set(friends.map(connection => connection.participants))
    }
    const followedIds = new Set(follows.map(follow => follow.journalId.toString())) // Journals reader follows
    const subscribedAuthorIds = new Set(subscriptions.map(subscription => subscription.authorId.toString())) // Authors this reader has subscribed to

    // Function to check if comment is missing or hidden
    const commentConcealed = (id) => {
        const comment = commentsById.get(id.toString()) // Get specific Comment doc from commentsById Map
        if (!comment || comment.isHidden) return true
        if (!comment.parentId) return false
        const parent = commentsById.get(comment.parentId.toString()) // Get its Parent comment doc from commentsById Map
        return (!parent || parent.isHidden)
    }

    // Function to decide if given row is stale, return true to delete
    const isStale = (row) => {
        const journal = row.journalId ? journalsById.get(row.journalId.toString()) : null // Journal related to the specific notif row
        const entry = row.entryId ? entriesById.get(row.entryId.toString()) : null // Entry related to the specific notif row

        if (row.journalId && !journal) return true // Delete Notif row if Journal doesn't exist
        if (row.entryId && !entry) return true // Delete Notif row if Entry doesn't exist
        if (row.commentId && commentConcealed(row.commentId)) return true // Delete Notif row if Comment doesn't exist or Hidden
        if (row.parentCommentId && commentConcealed(row.parentCommentId)) return true// Delete Notif row if Parent comment doesn't exist or Hidden

        if (row.type !== "post_likes" && row.actorId) {

            // Delete Notif row if Actor doesn't exist (user account deleted)
            if (!actorExists.has(row.actorId.toString())) return true

            // Delete Notif row if Reader blocked the Actor or vice-versa
            if (!reader.equals(row.actorId) && relationships.blocked.has(participantKey(reader, row.actorId))) return true
        }

        // The journal owner always sees their own journal. Everyone else needs full access.
        // follow_removed and journal_access_changed tell a reader that their access went down.
        // journal_created tells a paying subscriber about a new journal
        if (journal && !journal.authorId.equals(reader) && !ACCESS_NOTICE_TYPES.has(row.type) && !ANNOUNCEMENT_TYPES.has(row.type)) {

            if (entry) {
                // Delete Notif row if Entry is not readable
                return !canReadEntry(entry, journal, reader, relationships, followedIds, subscribedAuthorIds)
            }

            // Delete Notif row if Journal is not readable
            return !canReadJournal(journal, reader, relationships, followedIds, subscribedAuthorIds)
        }

        return false // All checks pass, keep row
    }

    const visible = [] // Valid Notif rows
    const staleIds = [] // Notif rows to be deleted

    for (const row of rows) {
        if (isStale(row)) {
            staleIds.push(row._id)
        } else {
            visible.push(row)
        }
    }

    if (staleIds.length) {
        runNotification(() =>

            // Delete the rows and emit to update the recipient with the deleted row ids
            retract({ _id: { $in: staleIds }, recipientId: reader })
        )
    }

    return visible // return Valid Notif rows
}

module.exports = { allowedRecipients, dropStale }