const { NOTIFICATION_TYPES } = require("../../utils/constant")
const { allowedRecipients } = require("../notificationAccessService")
const { writeOne, writeOnceMany } = require("./writeRowHelper")

// Sent at most once per recipient. A later repeat hits the unique dedupKey and is ignored.
const ONCE_TYPES = new Set(["journey_entry", "journey_completed", "journal_created"])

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

module.exports = {
    notify
}
