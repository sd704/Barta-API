const { Follow } = require("../../model/follow")
const { Subscription } = require("../../model/subscription")
const { asObjectId } = require("../notificationHelpers")
const { notify } = require("./notify")

// No. of followers we load per batch. A popular journal can have thousands of followers, and loading all of them at once would use too much memory.
const FOLLOWER_BATCH = 100

// Active followers who don't have paid subscription of this Author. A subscriber keeps full access, so an access change does not tell them.
const unpaidFollowers = async (authorId, followerIds) => {
    const paid = await Subscription.find({ authorId, subscriberId: { $in: followerIds } }).select("subscriberId").lean()
    const paidIds = new Set(paid.map(subscription => subscription.subscriberId.toString()))
    return followerIds.filter(id => !paidIds.has(id.toString()))
}

// Every active follower of the journal, notified in batches of 100.
const notifyFollowers = async ({ type, journalId, actorId, refs, dedupKey, change = null, unpaidOnly = false }) => {

    const journal = asObjectId(journalId)
    if (!journal) return 0

    let lastId = null // The last follow id. The next batch starts after it.
    let sent = 0 // Count total rows written

    // Loop until we run out of followers.
    while (true) {
        const query = { journalId: journal, status: "active" }

        // After a batch, continue after the last id. ID-based paging stays correct even when follows change meanwhile.
        if (lastId) {
            query._id = { $gt: lastId }
        }

        // Load a batch, in id order, with just the follower id.
        const follows = await Follow.find(query).sort({ _id: 1 }).limit(FOLLOWER_BATCH).select("followerId").lean()
        if (!follows.length) break // No more followers left

        lastId = follows[follows.length - 1]._id // Save last follow id

        const followerIds = follows.map(follow => follow.followerId)
        const recipientIds = unpaidOnly ?
            await unpaidFollowers(actorId, followerIds) // Get unpaid followers only to notify them
            : followerIds // Notify all followers

        // Notify this batch. `notify` applies the access rules to them.
        const rows = recipientIds.length ? await notify({ type, recipientIds, actorId, refs, dedupKey, change }) : []

        sent += rows.length // Update row written count

        // A short batch means it is the last one, so we skip one more empty query.
        if (follows.length < FOLLOWER_BATCH) break
    }

    return sent // Return how many followers were notified
}

module.exports = {
    FOLLOWER_BATCH,
    notifyFollowers
}
