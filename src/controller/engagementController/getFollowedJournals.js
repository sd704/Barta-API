const { cursorResponse } = require("../../utils/apiResponseHelper")
const { listFollowedJournals } = require("../../services/engagementServices/libraryService")

// What the first page says about the whole list
const listMessage = ({ followCount, readableCount, hiddenCount, total }) => {
    if (!followCount) return "You are not following any journals"
    if (!readableCount && !hiddenCount) return "No followed journals match this status"
    if (!readableCount) return "Your followed journals are currently unavailable because their visibility changed"
    if (!total) return "No followed journals match your search"
    if (hiddenCount) return "Some followed journals are hidden because their visibility changed"
    return "Journals you follow"
}

// For GET "/api/library/journals". Journals the reader can no longer open are left out.
const getFollowedJournals = async (req, res) => {
    const result = await listFollowedJournals({
        userId: req.userObj._id,
        status: req.query.status, // Optional journal status: active, paused, completed, or archived.
        search: req.search,
        ...req.list,
        limit: req.pagination.limit
    })
    const { data, nextCursor, total, hiddenCount } = result

    res.status(200).json(req.list.cursor
        ? cursorResponse("Journals you follow", data, nextCursor)
        : cursorResponse(listMessage(result), data, nextCursor, { total, hiddenCount }))
}

module.exports = { getFollowedJournals }
