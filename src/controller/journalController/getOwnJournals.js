const { Journal } = require("../../model/journal")
const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { SORTS } = require("../../services/journalServices/journalSortService")

// For GET "/api/journals" <- LoggedIn User's Journals
const getOwnJournals = async (req, res) => {
    const { page, limit, skip } = req.pagination
    const query = { authorId: req.userObj._id }

    if (req.query.status) {
        query.status = req.query.status
    }

    const [journals, total] = await Promise.all([
        Journal.find(query).select("-chapters").sort(SORTS[req.journalSort]).skip(skip).limit(limit).lean(), // Exclude Chapters
        Journal.countDocuments(query)
    ])

    res.status(200).json(paginatedResponse("Your journals", journals, total, page, limit))
}

module.exports = { getOwnJournals }
