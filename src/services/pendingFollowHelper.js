const { Follow } = require("../model/follow")

// Approves everyone waiting to follow this journal. Returns their ids, newest request first.
// Runs inside the caller's transaction. The caller adds them to followerCount.
const approvePendingFollows = async (journalId, session) => {
    const pending = await Follow.find({ journalId, status: "pending" }).select("followerId").sort({ createdAt: -1 }).session(session).lean()

    // Read before approving, because afterwards these ids are mixed with the older followers
    const followerIds = pending.map(follow => follow.followerId)
    if (!followerIds.length) return []

    await Follow.updateMany(
        { journalId, status: "pending", followerId: { $in: followerIds } },
        { $set: { status: "active" } },
        { session }
    )

    return followerIds
}

module.exports = { approvePendingFollows }
