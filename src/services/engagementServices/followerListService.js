const { Follow } = require("../../model/follow")
const { PUBLIC_PROFILE_FIELDS } = require("../../utils/constant")
const { blockedUserIds } = require("../journalReaderContextHelper")

// One page of a journal's followers. Returns { data, total, pendingCount }.
// pendingCount is only counted for the author (undefined for everyone else).
// status is the optional filter from the query: "pending" or "active". Only the author may see pending ones.
const listFollowers = async ({ journal, viewerId, isAuthor, status, skip, limit }) => {

    // Follows are kept when a block is created, so the list hides anyone blocked with the viewer, in either direction.
    // followerCount is the stored number of active follows and still includes them.
    const hiddenIds = await blockedUserIds(viewerId)

    const query = {
        journalId: journal._id,
        status: isAuthor ? (status || { $in: ["pending", "active"] }) : "active",
        followerId: { $nin: hiddenIds }
    }

    const [follows, total, pendingCount] = await Promise.all([
        Follow.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("followerId", PUBLIC_PROFILE_FIELDS).lean(),
        Follow.countDocuments(query),
        isAuthor
            ? Follow.countDocuments({ journalId: journal._id, status: "pending", followerId: { $nin: hiddenIds } })
            : Promise.resolve(undefined)
    ])

    const data = follows
        .filter(follow => follow.followerId)
        .map(follow => ({ user: follow.followerId, status: follow.status, followedAt: follow.createdAt }))

    return { data, total, pendingCount }
}

module.exports = { listFollowers }
