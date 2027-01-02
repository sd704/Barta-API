const { Journal } = require("../../model/journal")
const { cursorResponse } = require("../../utils/apiResponseHelper")
const { readKeysetPage } = require("../../utils/keysetHelper")
const { journalTextFilter } = require("../../services/journalServices/journalSortService")

// For GET "/api/journals" <- LoggedIn User's Journals
const getOwnJournals = async (req, res) => {
    const { status, search } = req.journalQuery
    const filter = {
        authorId: req.userObj._id,
        ...(status && { status }),
        ...(search && journalTextFilter(search))
    }

    const { data, nextCursor } = await readKeysetPage({
        model: Journal, filter, ...req.list, limit: req.pagination.limit, select: "-chapters" // Exclude Chapters
    })
    const total = req.list.cursor ? undefined : await Journal.countDocuments(filter)

    res.status(200).json(cursorResponse("Your journals", data, nextCursor, { total }))
}

module.exports = { getOwnJournals }
