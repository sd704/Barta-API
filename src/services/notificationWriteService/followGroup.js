const { asObjectId, dedupKeyFor } = require("../notificationHelpers")
const { upsertGroupRow } = require("./groupRowHelper")

// One row per journal for auto-approved follows, and one row per journal for pending requests.
// A new person is added to the front, the row moves up, and it becomes unread.
// Someone already in seenActorIds does not move the row or announce again.
const addFollowGroupNotification = async ({ type, recipientId, actorId, journalId }) => {

    if (type !== "journey_followed" && type !== "follow_request") {
        throw new Error(`${type} is not a follow group`)
    }

    const dedupKey = (type === "journey_followed") ?
        dedupKeyFor.journeyFollowed(journalId) :
        dedupKeyFor.followRequest(journalId)

    return upsertGroupRow({
        recipientId,
        actorId,
        dedupKey,
        skipIfSeen: true,
        fields: {
            // The filter already carries recipientId and dedupKey, and an upsert copies them onto a new row.

            // type and journalId are filled only when the row does not have them yet.
            type: { $ifNull: ["$type", type] },
            journalId: { $ifNull: ["$journalId", asObjectId(journalId)] }

            // Grouped follow rows have no single actor. actorId stays null
        }
    })
}

module.exports = {
    addFollowGroupNotification
}
