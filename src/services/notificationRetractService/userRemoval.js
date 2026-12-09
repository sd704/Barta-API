const { Notification } = require("../../model/notification")
const { asObjectId, withoutPerson } = require("../notificationHelpers")
const { pushRow, retract } = require("../notificationDeliveryService")
const { pullFromLikeGroups } = require("./likeGroups")
const { dropFollowMembers, hideFollowFaces } = require("./followRetract")

// For Block, every row related to blocked/blocker is deleted
// A like group is shared with other likers, so the blocked person is only taken out the list. The like itself stays, so actorCount stays.
const retractBetweenUsers = async (leftId, rightId) => {
    const left = asObjectId(leftId)
    const right = asObjectId(rightId)

    if (!left || !right) {
        return { deletedCount: 0 } // Nothing was deleted
    }

    const pairs = [[left, right], [right, left]] // Both direction

    // Delete all rows excluding 'post_likes'. 
    // '$or' to match either direction. If A->B or B->A match notif row, delete row.
    const deleted = await retract({
        $or: pairs.map(([recipientId, actorId]) => ({ recipientId, actorId, type: { $ne: "post_likes" } }))
    })

    // Remove user from Likes/Follows both sides, don't refresh count
    for (const [recipientId, actorId] of pairs) {
        await pullFromLikeGroups(recipientId, actorId, false)
        await hideFollowFaces(recipientId, actorId)
    }

    return deleted
}

// For Account deletion, runs after the DB transaction. Their own notifications, everything they caused, and rows about their journals go.
// Their likes were deleted, so like groups they were in are recounted.
const retractAccount = async (userId, journalIds = []) => {
    const user = asObjectId(userId) // User to be deleted
    if (!user) return

    const ownJournals = journalIds.map(asObjectId).filter(Boolean) // User's own journal IDs

    // Delete rows matching filter
    await retract({
        $or: [
            { recipientId: user }, // If user is the receiver
            { actorId: user, type: { $ne: "post_likes" } }, // If user is the actor excluding 'post_likes'
            ...(ownJournals.length ? [{ journalId: { $in: ownJournals } }] : []) // journalId in notif row matches one of 'ownJournals'
        ]
    })

    await pullFromLikeGroups(null, user, true) // Remove user from Likes and refresh count
    await dropFollowMembers(null, user) // Remove user from Follows and refresh count
    await removeSummaryFace(user) // Remove user from Follow summary
}

// Drops one deleted person from approval summary notif row.
const removeSummaryFace = async (userId) => {

    // Summaries that show this user
    const summaries = await Notification.find({ type: "follow_approved_summary", actors: userId }).select("_id recipientId").lean()

    for (const summary of summaries) {

        // Update row
        const row = await Notification.findOneAndUpdate(
            { _id: summary._id },
            [{
                $set: {
                    actors: withoutPerson("$actors", userId), // Remove the id from actors
                    actorCount: {

                        // If actorCount is null, put 0. Then substract 1 from actorCount. Then save max of (0, substracted value)
                        $max: [0, { $subtract: [{ $ifNull: ["$actorCount", 0] }, 1] }]
                    }
                }
            }],
            { returnDocument: "after", timestamps: false, updatePipeline: true }
        ).lean()

        if (row) {
            // Return updated row after DB write
            await pushRow(summary.recipientId, "notification:update", row)
        }
    }
}

module.exports = {
    retractBetweenUsers,
    retractAccount
}
