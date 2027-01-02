const { Follow } = require("../../model/follow")
const { PUBLIC_PROFILE_FIELDS } = require("../../utils/constant")
const { blockedUserIds } = require("../journalReaderContextHelper")
const { keyset, readKeysetPage } = require("../../utils/keysetHelper")

// Newest first
const followerSort = keyset("followers", [["createdAt", -1, "date"], ["_id", -1, "id"]])

// One page of a journal's followers. Returns { data, nextCursor } and, for the first page, total and pendingCount.
// pendingCount is only counted for the author (undefined for everyone else).
// status is the optional filter from the query: "pending" or "active". Only the author may see pending ones.
const listFollowers = async ({ journal, viewerId, isAuthor, status, spec, cursor, limit }) => {

    // Follows are kept when a block is created, so the list hides anyone blocked with the viewer, in either direction.
    // followerCount is the stored number of active follows and still includes them.
    const hiddenIds = await blockedUserIds(viewerId)

    const query = {
        journalId: journal._id,
        status: isAuthor ? (status || { $in: ["pending", "active"] }) : "active",
        followerId: { $nin: hiddenIds }
    }

    const [{ data: follows, nextCursor }, total, pendingCount] = await Promise.all([
        readKeysetPage({ model: Follow, filter: query, spec, cursor, limit, populate: { path: "followerId", select: PUBLIC_PROFILE_FIELDS } }),
        cursor ? undefined : Follow.countDocuments(query),
        !cursor && isAuthor
            ? Follow.countDocuments({ journalId: journal._id, status: "pending", followerId: { $nin: hiddenIds } })
            : undefined
    ])

    const data = follows
        .filter(follow => follow.followerId)
        .map(follow => ({ user: follow.followerId, status: follow.status, followedAt: follow.createdAt }))

    return { data, nextCursor, total, pendingCount }
}

module.exports = { listFollowers, followerSort }
