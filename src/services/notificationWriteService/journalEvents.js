const { Entry } = require("../../model/entry")
const { Subscription } = require("../../model/subscription")
const { asObjectId, dedupKeyFor } = require("../notificationHelpers")
const { notify } = require("./notify")
const { FOLLOWER_BATCH, notifyFollowers } = require("./followerBatchHelper")

// For a new entry, or an entry whose visibility changed. The notice goes to the journal's active followers.
// A follower who was already told about this entry is skipped.
const notifyJournalFollowersOfEntry = async (entryId) => {
    const entry = await Entry.findById(entryId).select("journalId authorId visibility").lean()
    if (!entry || entry.visibility === "private") return 0

    return notifyFollowers({
        type: "journey_entry",
        journalId: entry.journalId,
        actorId: entry.authorId,
        refs: { journalId: entry.journalId, entryId: entry._id },
        dedupKey: dedupKeyFor.journeyEntry(entry._id)
    })
}

// Tells every active follower that the journal was marked completed.
const notifyJourneyCompleted = async ({ journalId, authorId }) => {
    return notifyFollowers({
        type: "journey_completed",
        journalId,
        actorId: authorId,
        refs: { journalId },
        dedupKey: dedupKeyFor.journeyCompleted(journalId)
    })
}

// Tells every person who pays this author that they started a journal. One row per subscriber.
// A Subscription row is a paid subscriber. There is no cancelled state yet.
// a private journal is skipped, a friends-only journal is still announced.
const notifyJournalCreated = async ({ journalId, authorId }) => {
    const author = asObjectId(authorId)
    const journal = asObjectId(journalId)
    if (!author || !journal) return 0

    const dedupKey = dedupKeyFor.journalCreated(journal)
    let lastId = null
    let sent = 0

    while (true) {
        const query = { authorId: author }
        if (lastId) query._id = { $gt: lastId }

        const subscriptions = await Subscription.find(query).sort({ _id: 1 }).limit(FOLLOWER_BATCH).select("subscriberId").lean()
        if (!subscriptions.length) break
        lastId = subscriptions[subscriptions.length - 1]._id

        const rows = await notify({
            type: "journal_created",
            recipientIds: subscriptions.map(subscription => subscription.subscriberId),
            actorId: author,
            refs: { journalId: journal },
            dedupKey
        })
        sent += rows.length

        if (subscriptions.length < FOLLOWER_BATCH) break
    }

    return sent
}

// Check what a visibility change does to a follower who has no subscription
// Followers who lose the follow (going private, or a non-friend on going friends-only) get follow_removed from the controller instead.
const accessEffect = (from, to) => {

    // No change in visibility
    if (from === to) return null

    // Journal became 'subscriber only'. Non-paid users loose access.
    if (to === "subscribed") return "lost"

    // Non-friends were removed before this runs on a friends-only switch, so remaining followers can read it.
    if (from === "subscribed" && ["public", "selected", "friends"].includes(to)) return "regained"

    return null
}

// After a journal's visibility change is saved in DB, tell active non-paid followers that they lost or regained full access.
const notifyAccessChange = async ({ journalId, authorId, from, to }) => {
    const access = accessEffect(from, to)
    if (!access) return 0

    const author = asObjectId(authorId)
    return notifyFollowers({
        type: "journal_access_changed",
        journalId,
        actorId: author,
        refs: { journalId },
        dedupKey: dedupKeyFor.journalAccessChanged(journalId),
        change: { from, to, access },
        unpaidOnly: true // Subscribers had full access before and after, so they are left out.
    })
}

module.exports = {
    notifyJournalFollowersOfEntry,
    notifyJourneyCompleted,
    notifyJournalCreated,
    notifyAccessChange
}
