const { Notification } = require("../../model/notification")
const { BlockList } = require("../../model/blocklist")
const { participantKey } = require("../../utils/participantKeyHelper")
const { NOTIFICATION_ACTORS_SHOWN } = require("../../utils/constant")
const { asObjectId, withoutPerson } = require("../notificationHelpers")
const { pushRow } = require("../notificationDeliveryService")

// Shared by the follow rows and the like rows: ONE row for many people.
// A new person is added to the front, the row moves up, and it becomes unread.
// A person already in seenActorIds does not make the row unread and does not move it.
//
// fields: the $set fields that belong to one kind of row (type, journalId, entryId, recipientId).
// actorCount: pass a number to store it as given. Leave it out to count the distinct people in seenActorIds.
// skipIfSeen: return null before writing anything when the person is already counted.
// Returns the saved row, or null when nothing was written.
const upsertGroupRow = async ({ recipientId, actorId, dedupKey, fields, actorCount, skipIfSeen = false }) => {
    const recipient = asObjectId(recipientId)
    const actor = asObjectId(actorId)
    if (!recipient || !actor || !dedupKey || recipient.equals(actor)) return null

    const isBlocked = await BlockList.exists({ participants: participantKey(recipient, actor) })
    if (isBlocked) return null

    // Look up the current row to see whether this person was already counted.
    const existing = await Notification.findOne({ recipientId: recipient, dedupKey }).select("seenActorIds").lean()

    // true if actor is in seenActorIds, false if otherwise or row does not exist
    const alreadySeen = existing?.seenActorIds?.some(id => id.equals(actor)) ?? false
    if (skipIfSeen && alreadySeen) return null // Already counted, do not move the row or reshuffle the faces.

    // Condition true if actor is in seenActorIds, here ifNull checks seenActorIds from previous stage
    const actorIsKnown = { $in: [actor, { $ifNull: ["$seenActorIds", []] }] }

    const result = await Notification.findOneAndUpdate(
        { recipientId: recipient, dedupKey },
        [{
            $set: {
                ...fields,

                actorCount: actorCount !== undefined
                    ? actorCount
                    : { $size: { $setUnion: [{ $ifNull: ["$seenActorIds", []] }, [actor]] } },
                actors: { $slice: [{ $concatArrays: [[actor], withoutPerson("$actors", actor)] }, NOTIFICATION_ACTORS_SHOWN] },
                seenActorIds: { $setUnion: [{ $ifNull: ["$seenActorIds", []] }, [actor]] },

                // A new person makes the row unread (null). A repeat person keeps the old readAt, so nothing pops up again.
                readAt: {
                    $cond: [
                        actorIsKnown,
                        { $ifNull: ["$readAt", null] }, // if true, keep readAt from previous stage
                        null // if false, save readAt as null, turns this row unread
                    ]
                },

                accepted: false,
                createdAt: { $ifNull: ["$createdAt", "$$NOW"] }, // Database's current time ($$NOW)

                // A new person moves the row to the top (now). A repeat person leaves the order alone.
                updatedAt: {
                    $cond: [
                        actorIsKnown,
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

    const created = result.lastErrorObject?.updatedExisting === false // true when this call created the row.

    // Push when the row is new, or when this person is new. Someone already counted changes nothing the recipient should see.
    // notification:new when the row is created first time, notification:update when we add a person.
    if (created || !alreadySeen) {
        await pushRow(recipientId, created ? "notification:new" : "notification:update", result.value)
    }

    return result.value // Return the saved row.
}

module.exports = { upsertGroupRow }
