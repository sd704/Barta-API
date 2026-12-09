const { paginatedResponse } = require("../../utils/apiResponseHelper")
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

    const { page, limit, skip } = req.pagination

    const { data, total, pendingCount } = await listFollowers({
        journal,
        viewerId: req.userObj._id,
        isAuthor,
        status: req.query.status,
        skip,
        limit
    })

    res.status(200).json(paginatedResponse(
        `Followers of '${journal.title}'`,
        data,
        total,
        page,
        limit,
        {
            followerCount: journal.followerCount,
            ...(isAuthor ? { pendingCount } : {})
        }
    ))
}

module.exports = { getFollowers }
