const { Notification } = require("../../model/notification")
const { asObjectId, dedupKeyFor } = require("../notificationHelpers")
const { retract } = require("../notificationDeliveryService")
const { followGroupStatus, dropFollowMember, hideFollowFace } = require("./followGroupRowHelper")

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

module.exports = {
    dropFollowMembers,
    hideFollowFaces,
    removeFromFollowGroup,
    retractFollow
}
