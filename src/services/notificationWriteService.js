const { Notification } = require("../model/notification")
const { Entry } = require("../model/entry")
const { Follow } = require("../model/follow")
const { Subscription } = require("../model/subscription")
const { BlockList } = require("../model/blocklist")
const { participantKey } = require("../utils/participantKey")
const { NOTIFICATION_TYPES, NOTIFICATION_ACTORS_SHOWN } = require("../utils/constant")
const { asObjectId, uniqueIds, dedupKeyFor, refFields, withoutPerson, clip } = require("./notificationHelpers")
const { pushRow } = require("./notificationDeliveryService")
const { allowedRecipients } = require("./notificationAccessService")

// No. of followers we load per batch. A popular journal can have thousands of followers, and loading all of them at once would use too much memory.
const FOLLOWER_BATCH = 100

// Sent at most once per recipient. A later repeat hits the unique dedupKey and is ignored.
const ONCE_TYPES = new Set(["journey_entry", "journey_completed", "journal_created"])

// Writes (creates or refreshes) the notification row for ONE recipient.
const writeOne = async ({ recipientId, type, actorId, dedupKey, actorCount, refs, actors = [], change = null }) => {

    // The fields that are the same whether the row is new or refreshed.
    const base = {
        type, // Notification type
        actorId: asObjectId(actorId), // Who caused it.
        actorCount,
        readAt: null, // Unread
        accepted: false, // For friend requests
        change, // for follow_removed and journal_access_changed only
        ...refFields(refs) // journalId, entryId, commentId and parentCommentId (null when absent)
    }

    const recipient = asObjectId(recipientId)

    // follow_approved_summary has no dedupKey, so each bulk approve adds new row.
    if (!dedupKey) {

        const row = await Notification.create({
            recipientId: recipient,
            ...base,
            actors: uniqueIds(actors).slice(0, NOTIFICATION_ACTORS_SHOWN).map(id => asObjectId(id))
        })

        /// Emit new notification row to user
        await pushRow(recipientId, "notification:new", row)
        return row
    }

    // A repeat event refreshes the same row and marks it unread again.
    // A repeat can happen in case of two identical events race
    const result = await Notification.findOneAndUpdate(
        { recipientId: recipient, dedupKey },
        {
            $set: base,
            $setOnInsert: { recipientId: recipient, dedupKey, actors: [] } // $setOnInsert applies only when a new row is created
        },
        {
            upsert: true, // create if missing.
            returnDocument: "after", // updated doc
            includeResultMetadata: true, // return whether row existed before
            timestamps: true, // set createdAt on insert and refresh updatedAt
            setDefaultsOnInsert: true, // apply schema defaults to a newly created row.
            runValidators: true // check the enums because update queries skip validators by default.
        }
    )

    // `updatedExisting === false` means the row did not exist and was just created.
    const created = result.lastErrorObject?.updatedExisting === false

    // New rows are announced as "new", refreshed rows as "update". The UI uses this to add or replace a row.
    await pushRow(recipientId, created ? "notification:new" : "notification:update", result.value)

    // The updated doc comes in 'value' because we used 'includeResultMetadata', which adds a wrapper
    return result.value
}

// journey_entry and journey_completed sent to many followers in one write. A recipient who already has the row is skipped.
const writeOnceMany = async ({ recipientIds, type, actorId, dedupKey, refs }) => {

    if (!recipientIds.length) return []

    const now = new Date() // One time stamp for the whole batch.

    // One "upsert" operation per recipient, sent to the database as a single bulk request.
    const operations = recipientIds.map(recipientId => ({
        updateOne: {
            filter: { recipientId: asObjectId(recipientId), dedupKey },
            update: {

                // $setOnInsert writes the fields only when the row is created. An existing row is left completely untouched.
                $setOnInsert: {
                    recipientId: asObjectId(recipientId),
                    type,
                    dedupKey,
                    actorId: asObjectId(actorId),
                    actors: [], // Empty, because only like rows use these lists.
                    seenActorIds: [],
                    actorCount: 0,
                    readAt: null, // Unread.
                    accepted: false,
                    ...refFields(refs), // The journal / entry references
                    createdAt: now, // Set by hand, because automatic timestamps are turned off below.
                    updatedAt: now
                }
            },
            upsert: true, // Create the row if it does not exist.
            timestamps: false // Do not let Mongoose touch updatedAt on rows that already existed (and were skipped).
        }
    }))

    let upsertedIds = {} // IDs of rows that will be created.

    try {

        // ordered: false keeps going when one operation fails, so one bad recipient does not block the rest.
        const result = await Notification.bulkWrite(operations, { ordered: false })
        upsertedIds = result.upsertedIds || {} // new row id, only for inserted rows.
    } catch (err) {

        // Two writes racing for the same recipient: one wins, the other hits the unique index. The rest still ran.
        // Code 11000 is "duplicate key". Any other error is a real problem and is re-thrown.
        if (err.code !== 11000 && !err.writeErrors?.every(item => item.code === 11000)) throw err

        // Even when some operations failed, the others succeeded, so read their ids from the error's result.
        upsertedIds = err.result?.upsertedIds || err.result?.result?.upsertedIds || {}
    }

    const ids = Object.values(upsertedIds) // IDs of rows that were actually created.
    if (!ids.length) return []

    // Load the created rows so they can be serialized and pushed.
    const rows = await Notification.find({ _id: { $in: ids } }).lean()

    for (const row of rows) {
        // Emit new notification to all recipients
        await pushRow(row.recipientId, "notification:new", row)
    }

    return rows // Return the rows that were created.
}

// Filters out the actor, blocked pairs, and readers without access, then writes one row per recipient.
// The caller decides who the recipients are. This does not look up followers.
// The main entry point used by controllers.
const notify = async ({ type, recipientIds, actorId = null, refs = {}, dedupKey = null, actorCount = 0, actors = [], change = null }) => {

    if (!NOTIFICATION_TYPES.includes(type)) throw new Error(`Invalid notification type: ${type}`)

    // post_likes does not come through here. A like group is addLikeNotification.
    if (type === "post_likes") throw new Error("post_likes is written with addLikeNotification")

    // dedupKey check
    if (type === "follow_approved_summary" && dedupKey) throw new Error("follow_approved_summary does not use a dedupKey")
    if (type !== "follow_approved_summary" && !dedupKey) throw new Error(`${type} needs a dedupKey`)

    // Get recipients with access. Apply self check, deleted-user, block and access rules.
    const recipients = await allowedRecipients({ type, recipientIds, actorId, refs })

    // "Once" types are written in bulk and skip anyone who already has the row.
    if (ONCE_TYPES.has(type)) {

        // Creates notifications for all recipients in bulk and emits them.
        return writeOnceMany({ recipientIds: recipients, type, actorId, dedupKey, refs })
    }

    const rows = [] // The rows that will be written.

    // The other types are written one recipient at a time.
    // Each write is awaited in turn, so we never open hundreds of database operations at the same moment.
    for (const recipientId of recipients) {
        const row = await writeOne({ recipientId, type, actorId, dedupKey, actorCount, refs, actors, change })
        if (row) {
            rows.push(row)
        }
    }

    return rows // Return all rows written.
}

// Active followers who don't have paid subscription of this Author. A subscriber keeps full access, so an access change does not tell them.
const unpaidFollowers = async (authorId, followerIds) => {
    const paid = await Subscription.find({ authorId, subscriberId: { $in: followerIds } }).select("subscriberId").lean()
    const paidIds = new Set(paid.map(subscription => subscription.subscriberId.toString()))
    return followerIds.filter(id => !paidIds.has(id.toString()))
}

// Every active follower of the journal, notified in batches of 100.
const notifyFollowers = async ({ type, journalId, actorId, refs, dedupKey, change = null, unpaidOnly = false }) => {

    const journal = asObjectId(journalId)
    if (!journal) return 0

    let lastId = null // The last follow id. The next batch starts after it.
    let sent = 0 // Count total rows written

    // Loop until we run out of followers.
    while (true) {
        const query = { journalId: journal, status: "active" }

        // After a batch, continue after the last id. ID-based paging stays correct even when follows change meanwhile.
        if (lastId) {
            query._id = { $gt: lastId }
        }

        // Load a batch, in id order, with just the follower id.
        const follows = await Follow.find(query).sort({ _id: 1 }).limit(FOLLOWER_BATCH).select("followerId").lean()
        if (!follows.length) break // No more followers left

        lastId = follows[follows.length - 1]._id // Save last follow id

        const followerIds = follows.map(follow => follow.followerId)
        const recipientIds = unpaidOnly ?
            await unpaidFollowers(actorId, followerIds) // Get unpaid followers only to notify them
            : followerIds // Notify all followers

        // Notify this batch. `notify` applies the access rules to them.
        const rows = recipientIds.length ? await notify({ type, recipientIds, actorId, refs, dedupKey, change }) : []

        sent += rows.length // Update row written count

        // A short batch means it is the last one, so we skip one more empty query.
        if (follows.length < FOLLOWER_BATCH) break
    }

    return sent // Return how many followers were notified
}

// For a new entry, or an entry whose visibility changed. The notice goes to the journal's active followers.
// A follower who was already told about this entry is skipped.
const notifyJournalFollowersOfEntry = async (entryId) => {
    const entry = await Entry.findById(entryId).select("journalId authorId visibility").lean()
    if (!entry || entry.visibility === "private") return 0

    return notifyFollowers({
        type: "journey_entry",
        journalId: entry.journalId,
        actorId: entry.authorId,
        refs: { journalId: entry.journalId, entryId: entry._id },
        dedupKey: dedupKeyFor.journeyEntry(entry._id)
    })
}

// Tells every active follower that the journal was marked completed.
const notifyJourneyCompleted = async ({ journalId, authorId }) => {
    return notifyFollowers({
        type: "journey_completed",
        journalId,
        actorId: authorId,
        refs: { journalId },
        dedupKey: dedupKeyFor.journeyCompleted(journalId)
    })
}

// Tells every person who pays this author that they started a journal. One row per subscriber.
// A Subscription row is a paid subscriber. There is no cancelled state yet.
// a private journal is skipped, a friends-only journal is still announced.
const notifyJournalCreated = async ({ journalId, authorId }) => {
    const author = asObjectId(authorId)
    const journal = asObjectId(journalId)
    if (!author || !journal) return 0

    const dedupKey = dedupKeyFor.journalCreated(journal)
    let lastId = null
    let sent = 0

    while (true) {
        const query = { authorId: author }
        if (lastId) query._id = { $gt: lastId }

        const subscriptions = await Subscription.find(query).sort({ _id: 1 }).limit(FOLLOWER_BATCH).select("subscriberId").lean()
        if (!subscriptions.length) break
        lastId = subscriptions[subscriptions.length - 1]._id

        const rows = await notify({
            type: "journal_created",
            recipientIds: subscriptions.map(subscription => subscription.subscriberId),
            actorId: author,
            refs: { journalId: journal },
            dedupKey
        })
        sent += rows.length

        if (subscriptions.length < FOLLOWER_BATCH) break
    }

    return sent
}





// Check what a visibility change does to a follower who has no subscription
// Followers who lose the follow (going private, or a non-friend on going friends-only) get follow_removed from the controller instead.
const accessEffect = (from, to) => {

    // No change in visibility
    if (from === to) return null

    // Journal became 'subscriber only'. Non-paid users loose access.
    if (to === "subscribed") return "lost"

    // Non-friends were removed before this runs on a friends-only switch, so remaining followers can read it.
    if (from === "subscribed" && ["public", "selected", "friends"].includes(to)) return "regained"

    return null
}

// After a journal's visibility change is saved in DB, tell active non-paid followers that they lost or regained full access.
const notifyAccessChange = async ({ journalId, authorId, from, to }) => {
    const access = accessEffect(from, to)
    if (!access) return 0

    const author = asObjectId(authorId)
    return notifyFollowers({
        type: "journal_access_changed",
        journalId,
        actorId: author,
        refs: { journalId },
        dedupKey: dedupKeyFor.journalAccessChanged(journalId),
        change: { from, to, access },
        unpaidOnly: true // Subscribers had full access before and after, so they are left out.
    })
}

// Accepting a friend request keeps the receiver's row and sets accepted to true, so the UI shows "Accepted".
const markAccepted = async ({ recipientId, dedupKey }) => {
    const row = await Notification.findOneAndUpdate(
        { recipientId: asObjectId(recipientId), dedupKey },
        { $set: { accepted: true } },
        {
            returnDocument: "after", // Return the updated doc
            timestamps: true // update updatedAt, so the change shows as recent
        }
    )
    if (!row) return null

    // Emit user the updated notification, the UI should update old row to accepted
    await pushRow(recipientId, "notification:update", row)
    return row // Return the updated row.
}

// One row per entry. A new liker is added to the front, the row moves up, and it becomes unread.
// A person already in seenActorIds updates the count but not updatedAt.
const addLikeNotification = async ({ recipientId, actorId, journalId, entryId, actorCount }) => {
    const recipient = asObjectId(recipientId)
    const actor = asObjectId(actorId)
    const dedupKey = dedupKeyFor.postLikes(entryId)
    if (!recipient || !actor || !dedupKey || recipient.equals(actor)) return null

    const isBlocked = await BlockList.exists({ participants: participantKey(recipient, actor) })
    if (isBlocked) return null

    // Look up the current row to see whether this person was already counted.
    const existing = await Notification.findOne({ recipientId: recipient, dedupKey }).select("seenActorIds").lean()

    // true if actor is in seenActorIds, false if otherwise or row does not exist
    const alreadySeen = existing?.seenActorIds?.some(id => id.equals(actor)) ?? false

    const result = await Notification.findOneAndUpdate(
        { recipientId: recipient, dedupKey },
        [{
            $set: {
                recipientId: recipient,
                type: { $ifNull: ["$type", "post_likes"] }, // $ifNull only sets if type is null
                journalId: { $ifNull: ["$journalId", asObjectId(journalId)] },
                entryId: { $ifNull: ["$entryId", asObjectId(entryId)] },
                actorCount: Math.max(0, Number(actorCount) || 0),
                actors: { $slice: [{ $concatArrays: [[actor], withoutPerson("$actors", actor)] }, NOTIFICATION_ACTORS_SHOWN] },
                seenActorIds: { $setUnion: [{ $ifNull: ["$seenActorIds", []] }, [actor]] },

                // A new liker makes the row unread (null). A repeat liker keeps the old readAt, so nothing pops up again.
                readAt: {
                    $cond: [

                        // Condition true if actor is in seenActorIds, here ifNull checks seenActorIds from previous stage
                        { $in: [actor, { $ifNull: ["$seenActorIds", []] }] },
                        { $ifNull: ["$readAt", null] }, // if true, keep readAt from previous stage
                        null // if false, save readAt as null, turns this row unread
                    ]
                },

                accepted: false,
                createdAt: { $ifNull: ["$createdAt", "$$NOW"] }, // Database's current time ($$NOW)

                // A new liker moves the row to the top (now). A repeat liker leaves the order alone.
                updatedAt: {
                    $cond: [
                        // Condition true if actor is in seenActorIds, here ifNull checks seenActorIds from previous stage
                        { $in: [actor, { $ifNull: ["$seenActorIds", []] }] },
                        { $ifNull: ["$updatedAt", "$$NOW"] }, // if true, keep updatedAt from previous stage unless null
                        "$$NOW" // if false, save updatedAt as database's current time
                    ]
                }
            }
        }],
        {
            upsert: true,
            returnDocument: "after",
            includeResultMetadata: true,
            timestamps: false, // Automatic timestamps are off, so they do not overwrite the values chosen above.
            updatePipeline: true // updatePipeline allows the array form on this Mongoose version.
        }
    )

    const created = result.lastErrorObject?.updatedExisting === false // true when row was created

    // If a user liked, then unliked and liked again, this condition will be false.
    // In that case, the row is updated on next app reload (UI) or someone else not in seenActorIds likes it.
    if (created || !alreadySeen) {

        // Emit to recipient. notif:new when row is created first time, notif:update when we update a liker.
        await pushRow(recipientId, created ? "notification:new" : "notification:update", result.value)
    }

    return result.value // Return the saved row.
}

// One row per journal for auto-approved follows, and one row per journal for pending requests.
// A new person is added to the front, the row moves up, and it becomes unread.
// Someone already in seenActorIds does not move the row or announce again.
const addFollowGroupNotification = async ({ type, recipientId, actorId, journalId }) => {

    if (type !== "journey_followed" && type !== "follow_request") {
        throw new Error(`${type} is not a follow group`)
    }

    const recipient = asObjectId(recipientId)
    const actor = asObjectId(actorId)
    const dedupKey = (type === "journey_followed") ?
        dedupKeyFor.journeyFollowed(journalId) :
        dedupKeyFor.followRequest(journalId)

    if (!recipient || !actor || !dedupKey || recipient.equals(actor)) return null

    const isBlocked = await BlockList.exists({ participants: participantKey(recipient, actor) })
    if (isBlocked) return null

    // Look up the current row
    const existing = await Notification.findOne({ recipientId: recipient, dedupKey }).select("seenActorIds").lean()

    // true if actor is in seenActorIds, false if otherwise or row does not exist
    const alreadySeen = existing?.seenActorIds?.some(id => id.equals(actor)) ?? false
    if (alreadySeen) return null // Already counted, do not move the row or reshuffle the faces.


    const result = await Notification.findOneAndUpdate(
        { recipientId: recipient, dedupKey },
        [{
            $set: {

                // The filter already carries recipientId and dedupKey, and an upsert copies them onto a new row.

                // type and journalId are filled only when the row does not have them yet.
                type: { $ifNull: ["$type", type] },
                journalId: { $ifNull: ["$journalId", asObjectId(journalId)] },

                // Grouped follow rows have no single actor. actorId stays null

                actorCount: { $size: { $setUnion: [{ $ifNull: ["$seenActorIds", []] }, [actor]] } },
                actors: { $slice: [{ $concatArrays: [[actor], withoutPerson("$actors", actor)] }, NOTIFICATION_ACTORS_SHOWN] },
                seenActorIds: { $setUnion: [{ $ifNull: ["$seenActorIds", []] }, [actor]] },

                readAt: {
                    $cond: [
                        // Condition true if actor is in seenActorIds, here ifNull checks seenActorIds from previous stage
                        { $in: [actor, { $ifNull: ["$seenActorIds", []] }] },
                        { $ifNull: ["$readAt", null] }, // if true, keep readAt from previous stage
                        null // if false, save readAt as null, turns this row unread
                    ]
                },

                accepted: false,
                createdAt: { $ifNull: ["$createdAt", "$$NOW"] }, // Database's current time ($$NOW)

                // A new user moves the row to the top (now). A repeat user leaves the order alone.
                updatedAt: {
                    $cond: [
                        // Condition true if actor is in seenActorIds, here ifNull checks seenActorIds from previous stage
                        { $in: [actor, { $ifNull: ["$seenActorIds", []] }] },
                        { $ifNull: ["$updatedAt", "$$NOW"] }, // if true, keep updatedAt from previous stage unless null
                        "$$NOW" // if false, save updatedAt as database's current time
                    ]
                }
            }
        }],
        {
            upsert: true,
            returnDocument: "after",
            includeResultMetadata: true,
            timestamps: false, // Automatic timestamps are off, so they do not overwrite the values chosen above.
            updatePipeline: true // updatePipeline allows the array form on this Mongoose version.
        }
    )

    const created = result.lastErrorObject?.updatedExisting === false // true when this follow created the row.

    // Push when the row is new, or when this person is new. Someone already counted changes nothing the author should see.
    if (created || !alreadySeen) {

        // Emit to recipient
        await pushRow(recipientId, created ? "notification:new" : "notification:update", result.value)
    }

    return result.value // Return the saved row.
}

// One notice per active follower that the journal was deleted. The row stores the title and the author name.
// It stores no journalId and no actorId. The journal is gone, and a later name change must not rewrite this sentence.
// The author id is used only to leave out the author and anyone in a block with them.
const notifyJournalDeleted = async ({ journalId, authorId, journalTitle, authorName, followerIds }) => {
    const dedupKey = dedupKeyFor.journalDeleted(journalId)
    if (!dedupKey || !followerIds.length) return 0

    const recipients = await allowedRecipients({ type: "journal_deleted", recipientIds: followerIds, actorId: authorId, refs: {} })
    const title = clip(journalTitle, 140)
    const name = clip(authorName, 200)
    const now = new Date()
    let sent = 0

    for (let start = 0; start < recipients.length; start += FOLLOWER_BATCH) {
        const batch = recipients.slice(start, start + FOLLOWER_BATCH)
        const operations = batch.map(recipientId => ({
            updateOne: {
                filter: { recipientId: asObjectId(recipientId), dedupKey },
                update: {
                    $setOnInsert: {
                        recipientId: asObjectId(recipientId),
                        type: "journal_deleted",
                        dedupKey,
                        actorId: null,
                        actors: [],
                        seenActorIds: [],
                        actorCount: 0,
                        readAt: null,
                        accepted: false,
                        journalTitle: title,
                        authorName: name,
                        createdAt: now,
                        updatedAt: now
                    }
                },
                upsert: true,
                timestamps: false
            }
        }))

        let upsertedIds = {}
        try {
            const result = await Notification.bulkWrite(operations, { ordered: false })
            upsertedIds = result.upsertedIds || {}
        } catch (err) {
            if (err.code !== 11000 && !err.writeErrors?.every(item => item.code === 11000)) throw err
            upsertedIds = err.result?.upsertedIds || err.result?.result?.upsertedIds || {}
        }

        const ids = Object.values(upsertedIds)
        if (!ids.length) continue
        const rows = await Notification.find({ _id: { $in: ids } }).lean()
        for (const row of rows) await pushRow(row.recipientId, "notification:new", row)
        sent += rows.length
    }

    return sent
}

module.exports = {
    notify,
    notifyJournalFollowersOfEntry,
    notifyJourneyCompleted,
    notifyAccessChange,
    notifyJournalDeleted,
    notifyJournalCreated,
    markAccepted,
    addLikeNotification,
    addFollowGroupNotification
}