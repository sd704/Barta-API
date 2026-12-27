const { Journal } = require("../../model/journal")
const { Follow } = require("../../model/follow")
const { Subscription } = require("../../model/subscription")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { loadRelationships } = require("../journalReaderContextHelper")
const { incrementFollowerCount, decrementFollowerCount } = require("../followCounterHelper")
const { journalDiscoveryError } = require("../../policy/journalAccessPolicy")

// Creates the follow. Returns { status, title, authorId }. status is "active" or "pending" (the author must approve).
// A second follow by the same person fails with Mongo error 11000 (duplicate key). The caller decides what to answer.
const startFollowing = async ({ followerId, journalId }) => {
    return runInTransaction(async session => {
        const journal = await Journal.findById(journalId).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")

        const relationships = await loadRelationships(followerId, [journal.authorId], session)
        const discoveryError = journalDiscoveryError(journal, followerId, relationships) // Checks if Journal Author made this request
        if (discoveryError) throw httpError(discoveryError.statusCode, discoveryError.message)

        if (journal.visibility === "subscribed") {
            const paid = await Subscription.exists({ subscriberId: followerId, authorId: journal.authorId }).session(session)
            if (!paid) throw httpError(403, `Subscribe to this author to follow '${journal.title}'`)
        }

        // Only public, friends and paid+subscribed journals are followed instantly, everything else needs author's approval
        const status = ["public", "friends", "subscribed"].includes(journal.visibility) ? "active" : "pending"

        await Follow.create([{ followerId, journalId, status }], { session })

        if (status === "active") {
            await incrementFollowerCount(journalId, session)
        }

        return { status, title: journal.title, authorId: journal.authorId } // Required for notification and http response
    })
}

// The status of an existing follow, "pending" or "active". Undefined when there is none.
const findFollowStatus = async (followerId, journalId) => {
    const existing = await Follow.findOne({ followerId, journalId }).lean()
    return existing?.status
}

// Removes the follow. Returns { revealTitle, title, previousStatus, authorId }.
// revealTitle is false when the person can no longer discover the journal, so its title is not shown to them.
const stopFollowing = async ({ followerId, journalId }) => {
    return runInTransaction(async session => {
        const journal = await Journal.findById(journalId).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")
        if (journal.authorId.equals(followerId)) throw httpError(403, "You cannot unfollow your own journal")

        const deleted = await Follow.findOneAndDelete({ followerId, journalId }, { session })
        if (!deleted) {
            // A private journal has no followers. Same answer as a missing journal, so it does not reveal that it exists.
            throw httpError(404, journal.visibility === "private" ? "Journal does not exist" : "You are not following this journal")
        }

        if (deleted.status === "active") {
            await decrementFollowerCount(journalId, session)
        }

        const relationships = await loadRelationships(followerId, [journal.authorId], session)
        const revealTitle = !journalDiscoveryError(journal, followerId, relationships)

        return { revealTitle, title: journal.title, previousStatus: deleted.status, authorId: journal.authorId }
    })
}

module.exports = {
    startFollowing,
    findFollowStatus,
    stopFollowing
}
