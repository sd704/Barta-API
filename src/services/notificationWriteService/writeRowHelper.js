const { Notification } = require("../../model/notification")
const { NOTIFICATION_ACTORS_SHOWN } = require("../../utils/constant")
const { asObjectId, uniqueIds, refFields } = require("../notificationHelpers")
const { pushRow } = require("../notificationDeliveryService")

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

    return insertMissingRows(operations)
}

// Sends the upsert operations as one bulk request, then pushes and returns only the rows that were really created.
// Used by every "send once to many people" notification.
const insertMissingRows = async (operations) => {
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

module.exports = {
    writeOne,
    writeOnceMany,
    insertMissingRows
}
