const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { loadSavedEntries } = require("../../services/engagementServices/libraryService")

// For GET "/api/library/bookmarks". Entry body is omitted. 
const getSavedEntries = async (req, res) => {
    const { page, limit, skip } = req.pagination
    const type = req.query.type // Optional entry type: journal, decision, milestone, failure, lesson, or launch.

    const { bookmarkCount, visible, hiddenCount } = await loadSavedEntries(req.userObj._id, type)

    let message = "Saved entries"

    if (!bookmarkCount) message = "You have not saved any entries"
    else if (!visible.length && !hiddenCount) message = "No saved entries match this type"
    else if (!visible.length) message = "Your saved entries are currently unavailable because their visibility changed"
    else if (hiddenCount) message = "Some saved entries are hidden because their visibility changed"

    res.status(200).json(paginatedResponse(
        message,
        visible.slice(skip, skip + limit),
        visible.length,
        page,
        limit,
        { hiddenCount }
    ))
}

module.exports = { getSavedEntries }
