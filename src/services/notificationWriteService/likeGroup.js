const { asObjectId, dedupKeyFor } = require("../notificationHelpers")
const { upsertGroupRow } = require("./groupRowHelper")

// One row per entry. A new liker is added to the front, the row moves up, and it becomes unread.
// A person already in seenActorIds updates the count but not updatedAt.
const addLikeNotification = async ({ recipientId, actorId, journalId, entryId, actorCount }) => {
    return upsertGroupRow({
        recipientId,
        actorId,
        dedupKey: dedupKeyFor.postLikes(entryId),
        actorCount: Math.max(0, Number(actorCount) || 0),
        fields: {
            recipientId: asObjectId(recipientId),
            type: { $ifNull: ["$type", "post_likes"] }, // $ifNull only sets if type is null
            journalId: { $ifNull: ["$journalId", asObjectId(journalId)] },
            entryId: { $ifNull: ["$entryId", asObjectId(entryId)] }
        }
    })
}

module.exports = {
    addLikeNotification
}
