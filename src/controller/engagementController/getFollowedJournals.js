const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { loadFollowedJournals } = require("../../services/engagementServices/libraryService")

// For GET "/api/library/journals"
// Loads every active follow, hides journals the reader can no longer open, then slices the page in memory.
const getFollowedJournals = async (req, res) => {
    const { page, limit, skip } = req.pagination
    const status = req.query.status // Optional journal status: active, paused, completed, or archived.

    const { followCount, visibleJournals, hiddenCount } = await loadFollowedJournals(req.userObj._id, status)

    let message = "Journals you follow"

    if (!followCount) message = "You are not following any journals"
    else if (!visibleJournals.length && !hiddenCount) message = "No followed journals match this status"
    else if (!visibleJournals.length) message = "Your followed journals are currently unavailable because their visibility changed"
    else if (hiddenCount) message = "Some followed journals are hidden because their visibility changed"

    res.status(200).json(paginatedResponse(
        message,
        visibleJournals.slice(skip, skip + limit), // Page after filtering, so hidden journals do not leave holes in a page.
        visibleJournals.length,
        page,
        limit,
        { hiddenCount }
    ))
}

module.exports = { getFollowedJournals }
