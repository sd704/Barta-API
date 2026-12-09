const { Entry } = require("../../model/entry")
const { Follow } = require("../../model/follow")
const { ENTRY_VISIBILITY_BY_JOURNAL } = require("../../utils/constant")
const { participantKey } = require("../../utils/participantKeyHelper")
const { loadRelationships } = require("../journalReaderContextHelper")

// What the transaction did to followers. The notifications after commit are built from this.
const NO_FOLLOWER_CHANGES = {
    removedFollowerIds: [],
    approvedFollowerIds: [],
    becamePrivate: false,
    becameFriendsOnly: false
}

// Entries that the new journal visibility does not allow adopt the journal's new visibility.
const rewriteEntries = async (journal, visibility, session) => {
    const entryUpdate = { visibility }
    if (visibility === "private") {
        entryUpdate.commentsAllowed = false
    }

    await Entry.updateMany(
        {
            journalId: journal._id,
            visibility: { $nin: ENTRY_VISIBILITY_BY_JOURNAL[visibility] } // Matches entries whose visibility the new journal visibility forbids.
        },
        { $set: entryUpdate }, // entries adopt the journal's new visibility.
        { session }
    )

    // Comments are not allowed in Private entries
    if (visibility === "private") {
        await Entry.updateMany(
            { journalId: journal._id, commentsAllowed: true },
            { $set: { commentsAllowed: false } },
            { session }
        )
    }
}

// A private journal has no followers. Active followers are removed (and told after commit), and pending requests are dropped.
const removeAllFollowers = async (journal, session) => {
    const followers = await Follow.find({ journalId: journal._id, status: "active" }).select("followerId").session(session).lean()

    await Follow.deleteMany({ journalId: journal._id }, { session }) // Delete all followers
    journal.followerCount = 0

    return { removedFollowerIds: followers.map(follow => follow.followerId), approvedFollowerIds: [] }
}

// Nobody needs approval on a public journal, so everyone who was waiting is approved now.
const approveAllPending = async (journal, session) => {
    const pending = await Follow.find({ journalId: journal._id, status: "pending" }).select("followerId").sort({ createdAt: -1 }).session(session).lean()

    // Save before approving because after approval these IDs get mixed with already approved followers
    const approvedFollowerIds = pending.map(follow => follow.followerId)

    const approved = await Follow.updateMany(
        { journalId: journal._id, status: "pending", followerId: { $in: approvedFollowerIds } },
        { $set: { status: "active" } },
        { session }
    )

    if (approved.modifiedCount) {
        journal.$inc("followerCount", approved.modifiedCount) // Only active followers are counted.
    }

    return { removedFollowerIds: [], approvedFollowerIds }
}

// A friends-only journal is for the author's friends. Everyone else who follows or is waiting is removed, and told after commit.
// A friend who was waiting is approved, because friends follow a friends-only journal without approval.
const keepOnlyFriends = async (journal, session) => {
    const follows = await Follow.find({ journalId: journal._id }).select("followerId status").sort({ createdAt: -1 }).session(session).lean()
    const { friends } = await loadRelationships(journal.authorId, follows.map(follow => follow.followerId), session)
    const isFriend = follow => friends.has(participantKey(journal.authorId, follow.followerId))

    const removed = follows.filter(follow => !isFriend(follow))
    const removedFollowerIds = removed.map(follow => follow.followerId)
    const approvedFollowerIds = follows.filter(follow => isFriend(follow) && (follow.status === "pending")).map(follow => follow.followerId)

    // Delete all non friends follows (both approved and pending)
    if (removedFollowerIds.length) {
        await Follow.deleteMany({ journalId: journal._id, followerId: { $in: removedFollowerIds } }, { session })
    }

    // Approve all friends who were waiting
    if (approvedFollowerIds.length) {
        await Follow.updateMany(
            { journalId: journal._id, status: "pending", followerId: { $in: approvedFollowerIds } },
            { $set: { status: "active" } },
            { session }
        )
    }

    // Only active follows are counted: approved friends add to it, removed active followers are subtracted.
    const countChange = approvedFollowerIds.length - removed.filter(follow => follow.status === "active").length
    if (countChange) {
        journal.$inc("followerCount", countChange) // increment count
    }

    return { removedFollowerIds, approvedFollowerIds }
}

// What each new visibility does to followers. "selected" and "subscribed" keep them as they are.
const FOLLOWER_RULES = {
    private: removeAllFollowers,
    public: approveAllPending,
    friends: keepOnlyFriends
}

// Runs inside the update transaction, before the journal itself is saved.
// Rewrites the entries, then changes followers by the rule of the new visibility. Returns what to notify after commit.
const applyVisibilityChange = async (journal, visibility, session) => {
    await rewriteEntries(journal, visibility, session)

    const rule = FOLLOWER_RULES[visibility]
    const followerChanges = rule ? await rule(journal, session) : {}

    return {
        ...NO_FOLLOWER_CHANGES,
        ...followerChanges,
        becamePrivate: visibility === "private",
        becameFriendsOnly: visibility === "friends"
    }
}

module.exports = {
    NO_FOLLOWER_CHANGES,
    applyVisibilityChange
}
