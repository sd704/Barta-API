const { asObjectId, dedupKeyFor, clip } = require("../notificationHelpers")
const { allowedRecipients } = require("../notificationAccessService")
const { FOLLOWER_BATCH } = require("./followerBatchHelper")
const { insertMissingRows } = require("./writeRowHelper")

// One notice per active follower that the journal was deleted. The row stores the title and the author name.
// It stores no journalId and no actorId. The journal is gone, and a later name change must not rewrite this sentence.
// The author id is used only to leave out the author and anyone in a block with them.
const notifyJournalDeleted = async ({ journalId, authorId, journalTitle, authorName, followerIds }) => {
    const dedupKey = dedupKeyFor.journalDeleted(journalId)
    if (!dedupKey || !followerIds.length) return 0

    const recipients = await allowedRecipients({ type: "journal_deleted", recipientIds: followerIds, actorId: authorId, refs: {} })
    const title = clip(journalTitle, 140)
    const name = clip(authorName, 200)
    const now = new Date()
    let sent = 0

    for (let start = 0; start < recipients.length; start += FOLLOWER_BATCH) {
        const batch = recipients.slice(start, start + FOLLOWER_BATCH)
        const operations = batch.map(recipientId => ({
            updateOne: {
                filter: { recipientId: asObjectId(recipientId), dedupKey },
                update: {
                    $setOnInsert: {
                        recipientId: asObjectId(recipientId),
                        type: "journal_deleted",
                        dedupKey,
                        actorId: null,
                        actors: [],
                        seenActorIds: [],
                        actorCount: 0,
                        readAt: null,
                        accepted: false,
                        journalTitle: title,
                        authorName: name,
                        createdAt: now,
                        updatedAt: now
                    }
                },
                upsert: true,
                timestamps: false
            }
        }))

        const rows = await insertMissingRows(operations)
        sent += rows.length
    }

    return sent
}

module.exports = {
    notifyJournalDeleted
}
