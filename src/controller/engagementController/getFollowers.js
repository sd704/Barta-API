const { cursorResponse } = require("../../utils/apiResponseHelper")
const { listFollowers } = require("../../services/engagementServices/followerListService")

// For GET "/api/journals/:jid/followers"
const getFollowers = async (req, res) => {
    const journal = req.journal
    const { isAuthor, mode } = req.journalAccess

    if (mode !== "full") {
        return res.status(200).json({
            message: `Follower profiles for '${journal.title}' are available after access is approved`,
            data: { followerCount: journal.followerCount, followers: null }
        })
    }

    if (!isAuthor && req.query.status === "pending") {
        return res.status(403).json({ message: "Only the journal author can review pending follow requests" })
    }

    const { data, nextCursor, total, pendingCount } = await listFollowers({
        journal,
        viewerId: req.userObj._id,
        isAuthor,
        status: req.query.status,
        ...req.list,
        limit: req.pagination.limit
    })

    res.status(200).json(cursorResponse(
        `Followers of '${journal.title}'`,
        data,
        nextCursor,
        { total, pendingCount, followerCount: journal.followerCount }
    ))
}

module.exports = { getFollowers }
