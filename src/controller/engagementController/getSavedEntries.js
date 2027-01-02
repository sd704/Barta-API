const { cursorResponse } = require("../../utils/apiResponseHelper")
const { listSavedEntries, listBookmarkFolders } = require("../../services/engagementServices/libraryService")

// What the first page says about the whole list
const listMessage = ({ bookmarkCount, readableCount, hiddenCount, total }) => {
    if (!bookmarkCount) return "You have not saved any entries"
    if (!readableCount && !hiddenCount) return "No saved entries match this type"
    if (!readableCount) return "Your saved entries are currently unavailable because their visibility changed"
    if (!total) return "No saved entries match your search"
    if (hiddenCount) return "Some saved entries are hidden because their visibility changed"
    return "Saved entries"
}

// For GET "/api/library/bookmarks". Entry body is omitted. groupBy=journal gives folders instead of entries.
const getSavedEntries = async (req, res) => {
    const list = req.query.groupBy === "journal" ? listBookmarkFolders : listSavedEntries

    const result = await list({
        userId: req.userObj._id,
        type: req.query.type, // Optional entry type: journal, decision, milestone, failure, lesson, or launch.
        journalId: req.bookmarkJournalId, // Optional: only the saves of one journal
        search: req.search,
        ...req.list,
        limit: req.pagination.limit
    })
    const { data, nextCursor, total, folderCount, hiddenCount } = result

    res.status(200).json(req.list.cursor
        ? cursorResponse("Saved entries", data, nextCursor)
        : cursorResponse(listMessage(result), data, nextCursor, { total, folderCount, hiddenCount }))
}

module.exports = { getSavedEntries }
