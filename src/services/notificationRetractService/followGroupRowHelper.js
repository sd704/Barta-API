const { Notification } = require("../../model/notification")
const { Follow } = require("../../model/follow")
const { NOTIFICATION_ACTORS_SHOWN } = require("../../utils/constant")
const { pushRow, retract } = require("../notificationDeliveryService")

// The latest followers, skipping one blocked person.
const latestFollowers = async (journalId, status, memberIds, skipId) => {

    const ids = memberIds.filter(id => !skipId || !id.equals(skipId))
    if (!ids.length) return [] // Nobody left to show.

    // Using '$in: ids' so we don't pull other followers not related to this row. ids is seenActorIds
    const follows = await Follow.find({ journalId, status, followerId: { $in: ids } })
        .sort({ createdAt: -1 }) // Latest follower first
        .limit(NOTIFICATION_ACTORS_SHOWN) // Limit users returned
        .select("followerId") // Get only ID
        .lean()

    return follows.map(follow => follow.followerId)
}

// Active follows and pending requests use different rows, and a different Follow status.
const followGroupStatus = { journey_followed: "active", follow_request: "pending" }

// Saves new faces on one follow group. updatedAt stays, so the row does not move up the list.
// members replaces seenActorIds and actorCount. null leaves both unchanged (for block).
const writeFollowFaces = async (group, faces, members) => {

    const row = await Notification.findOneAndUpdate(
        { _id: group._id }, // Match notif row
        [{
            $set: {
                actors: { $literal: faces }, // The latest followers faces. Blocked user removed. $literal stores this array as the value.
                seenActorIds: members ? { $literal: members } : "$seenActorIds", // members is updated in case of unfollow or user deletion
                actorCount: members ? members.length : "$actorCount" // Count is also updated in case of unfollow or user deletion
            }
        }],
        {
            returnDocument: "after", // Get updated doc
            timestamps: false, // Do not update updatedAt.
            updatePipeline: true // updatePipeline allows the array form.
        }
    ).lean()

    if (row) {
        // Emit user about the row update
        await pushRow(group.recipientId, "notification:update", row)
    }
    return row
}

// Remove from follow notif when -> approved, unfollow, withdrawn request, reject, remove, or deleted account.
// IDs removed from seenActorIds, the count drops, and the next follower fills actors.
const dropFollowMembersFromRow = async (group, actorIds) => {

    const status = followGroupStatus[group.type] // The status this row represents
    const leaving = new Set(actorIds.map(id => id.toString()))
    const members = (group.seenActorIds || []).filter(id => !leaving.has(id.toString()))

    // If nobody left, remove the whole row
    if (members.length === 0) {
        await retract({ _id: group._id })
        return null
    }

    // Get latest faces, deleted user already removed from members -> seenActorIds
    const faces = await latestFollowers(group.journalId, status, members, null)

    // Return updated row after DB write
    return writeFollowFaces(group, faces, members) // Update actors, seenActorIds and count
}

// Remove from follow notif when -> blocked. 
// The follow stays, so seenActorIds and the count stay. The face is hidden and the next follower fills the gap.
const hideFollowFace = async (group, actorId) => {

    const status = followGroupStatus[group.type] // The status this row represents
    const members = group.seenActorIds || []

    // Skip this person. Their follow row is still there, so a search of every follower would include them.
    const faces = await latestFollowers(group.journalId, status, members, actorId)

    // Return updated row after DB write
    return writeFollowFaces(group, faces, null) // Update actors only
}

module.exports = {
    followGroupStatus,
    dropFollowMembersFromRow,
    hideFollowFace
}
