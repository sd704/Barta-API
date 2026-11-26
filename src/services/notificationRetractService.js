const { Notification } = require("../model/notification")
const { Entry } = require("../model/entry")
const { Like } = require("../model/like")
const { Follow } = require("../model/follow")
const { NOTIFICATION_ACTORS_SHOWN } = require("../utils/constant")
const { asObjectId, dedupKeyFor, withoutPerson } = require("./notificationHelpers")
const { pushRow, retract } = require("./notificationDeliveryService")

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
    await pullFromFollowGroups(null, user, true) // Remove user from Follows and refresh count
    await removeSummaryFace(user) // Remove user from Follow summary
}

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

// Remove from follow notif when -> unfollow, withdrawn request, reject, remove, or deleted account.
// ID removed from seenActorIds, the count drops, and the next follower fills actors.
const dropFollowMember = async (group, actorId) => {

    const status = followGroupStatus[group.type] // The status this row represents
    const members = (group.seenActorIds || []).filter(id => !id.equals(actorId))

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

// Load follow groups
const findFollowGroups = async (recipientId, actorId) => {

    // Follow groups whose seenActorIds contains given user
    const query = { type: { $in: ["journey_followed", "follow_request"] }, seenActorIds: actorId }

    // If recipient, get only that author's rows. If null, every author is included.
    const recipient = asObjectId(recipientId)
    if (recipient) {
        query.recipientId = recipient
    }

    return Notification.find(query).select("_id recipientId journalId type seenActorIds").lean()
}

// For Account deletion. Every author's followed and request rows drop this user.
const dropFollowMembers = async (recipientId, actorId) => {
    const groups = await findFollowGroups(recipientId, actorId) // Load all related notification rows
    for (const group of groups) {
        await dropFollowMember(group, actorId)
    }
}

// For Block. Every author's followed and request rows hide this user.
const hideFollowFaces = async (recipientId, actorId) => {
    const groups = await findFollowGroups(recipientId, actorId) // Load all related notification rows
    for (const group of groups) {
        await hideFollowFace(group, actorId)
    }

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

// Takes one person out of one journal's followed row, or its request row.
// Used when the author approves, rejects, or removes that one person.
const removeFromFollowGroup = async ({ journalId, authorId, followerId, type }) => {

    const recipient = asObjectId(authorId)
    const actor = asObjectId(followerId)

    const dedupKey = (type === "journey_followed") ?
        dedupKeyFor.journeyFollowed(journalId) :
        dedupKeyFor.followRequest(journalId)

    if (!recipient || !actor || !dedupKey || !followGroupStatus[type]) return null

    // Match row where person exists
    const group = await Notification.findOne({ recipientId: recipient, dedupKey, seenActorIds: actor })
        .select("_id recipientId journalId type seenActorIds")
        .lean()

    return (group ? await dropFollowMember(group, actor) : null) // Drop user and return updated row
}

// A follow ended: unfollow, a withdrawn request, reject, remove, or a friendship that ended.
// The author's group row loses this person and stays where it is. No separate "unfollowed" notification is created.
// The follower's own "your follow was approved" and "your access changed" rows go. The one-time approval summary is left untouched.
const retractFollow = async ({ journalId, authorId, followerId }) => {

    // The person may be in the followed row, the request row, or neither. Each call does nothing when they are absent.
    await removeFromFollowGroup({ journalId, authorId, followerId, type: "journey_followed" })
    await removeFromFollowGroup({ journalId, authorId, followerId, type: "follow_request" })

    // The follower's own approval and access rows for this journal is removed
    await retract({
        recipientId: asObjectId(followerId),
        dedupKey: { $in: [dedupKeyFor.followApproved(journalId), dedupKeyFor.journalAccessChanged(journalId)] }
    })
}

// A deleted or hidden comment. Rows about it, and about replies under it, go.
// A deleted top-level comment takes its replies with it. A hidden one hides them from readers.
const retractComment = (comment) => {

    const filter = comment.parentId ?
        { commentId: asObjectId(comment._id) } : // Has a parentId, so this is a regular comment
        {
            $or: [
                { commentId: asObjectId(comment._id) },
                { parentCommentId: asObjectId(comment._id) }
            ]
        }

    return retract(filter)
}

module.exports = {
    retract,
    retractBetweenUsers,
    retractAccount,
    retractFollow,
    removeFromFollowGroup,
    retractComment,
    removeLikeNotification
}