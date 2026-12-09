const { Notification } = require("../../model/notification")
const { Entry } = require("../../model/entry")
const { Like } = require("../../model/like")
const { NOTIFICATION_ACTORS_SHOWN } = require("../../utils/constant")
const { asObjectId, dedupKeyFor, withoutPerson } = require("../notificationHelpers")
const { pushRow, retract } = require("../notificationDeliveryService")

// Get latest Likers
const latestLikers = async (entryId, skipId) => {
    const query = { entryId }
    if (skipId) {
        query.userId = { $ne: skipId } // To remove a certain user
    }

    // Likes sorted by time descending
    const likes = await Like.find(query).sort({ createdAt: -1 }).limit(NOTIFICATION_ACTORS_SHOWN).select("userId").lean()
    return likes.map(like => like.userId)
}

// For Block or Delete user in post_likes
// Remove a user from Likes. refreshCount reads the entry's likeCount again, for when their like was deleted too.
// A group with nobody left and no likes is removed.
const pullFromLikeGroups = async (recipientId, actorId, refreshCount = false) => {

    // 'seenActorIds: actorId' matches groups whose array contains this person.
    const query = { type: "post_likes", seenActorIds: actorId }

    const recipient = asObjectId(recipientId) // Entry Author/ Blocker
    if (recipient) {
        query.recipientId = recipient
    }

    // Get the notification where -> type: "post_likes", seenActorIds: actorId, recipientId: recipient
    const groups = await Notification.find(query).select("_id recipientId entryId").lean()

    for (const group of groups) {
        let actorCount = 0

        // If 'like' was deleted, we need to refresh count
        if (refreshCount) {
            const entry = await Entry.findById(group.entryId).select("likeCount").lean() // get likeCount of specific Entry
            actorCount = entry?.likeCount ?? 0

            if (actorCount === 0) {
                await retract({ _id: group._id }) // Delete the notif row if no Likes
                continue // Skip below code and move to next group
            }
        }

        const faces = await latestLikers(group.entryId, actorId) // Get latest Likers from DB excluding actorId

        // Update the notification row
        const row = await Notification.findOneAndUpdate(
            { _id: group._id },
            [{
                $set: {
                    actors: { $literal: faces }, // Latest Likers, '$literal' stores this array as value (userId array)

                    // Remove user 'actorId' from seenActorIds
                    // Keep id on block, later like is unannounced. Account deletion deletes it as Like is deleted.
                    seenActorIds: refreshCount ? withoutPerson("$seenActorIds", actorId) : "$seenActorIds",

                    // If count is refreshed, keep updated one, else the old value
                    // '$literal' stores number as value
                    actorCount: refreshCount ? { $literal: actorCount } : "$actorCount"
                }
            }],
            {
                returnDocument: "after", // Get the updated row
                timestamps: false, // keeps updatedAt unchanged
                updatePipeline: true // updatePipeline allows the array form on this Mongoose version.
            }
        ).lean()

        if (row) {

            // Emit the updated post_likes notification
            await pushRow(group.recipientId, "notification:update", row)
        }
    }
}

// For Unlike
// Drops the liker from list. At a count of zero the row is removed.
// This function only works for a single entry related row, 'pullFromLikeGroups' works for all rows actorId needs to be removed from
const removeLikeNotification = async ({ recipientId, actorId, entryId, actorCount }) => {
    const recipient = asObjectId(recipientId) // Entry author ID
    const actor = asObjectId(actorId) // User who unliked entry
    const dedupKey = dedupKeyFor.postLikes(entryId)
    if (!recipient || !actor || !dedupKey) return null

    const count = Math.max(0, Number(actorCount) || 0)

    // Delete the notif row if no Likes
    if (count === 0) {
        await retract({ recipientId: recipient, dedupKey })
        return null
    }

    const faces = await latestLikers(entryId, actor) // Get latest Likers from DB excluding actor

    // Update the notification row
    const row = await Notification.findOneAndUpdate(
        { recipientId: recipient, dedupKey }, // Match the row using unique dedupKey
        [{
            $set: {
                actorCount: count, // Latest Like count
                actors: { $literal: faces }
            }
        }],
        {
            returnDocument: "after", // Get the updated row
            timestamps: false, // keeps updatedAt unchanged
            updatePipeline: true // updatePipeline allows the array form on this Mongoose version.
        }
    ).lean()

    if (!row) return null

    // Emit the updated post_likes notification
    await pushRow(recipientId, "notification:update", row)
    return row
}

module.exports = {
    pullFromLikeGroups,
    removeLikeNotification
}
