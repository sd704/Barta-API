const { parseSearchText, parseSearchName, parseSearchFilter, parseSearchId } = require("../validation/searchValidation")

// Express 5 parses req.query again on every read, so the checked values are stored on req.searchQuery.

// Reads the search values with a parser and stores them, or sends the 400.
const readSearch = (parse) => (req, res, next) => {
    try {
        req.searchQuery = parse(req.query)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// GET /api/search/username
const validateNameSearch = readSearch(query => ({ username: parseSearchName(query.username), filter: parseSearchFilter(query.filter) }))

// GET /api/search/suggestions
const validateSuggestionSearch = readSearch(query => ({ username: parseSearchName(query.username) }))

// GET /api/search/email
const validateEmailSearch = readSearch(query => ({ email: parseSearchText(query.email, "email") }))

// GET /api/search/id. The id is lowercase from here on.
const validateIdSearch = readSearch(query => ({ id: parseSearchId(query.id) }))

module.exports = { validateNameSearch, validateSuggestionSearch, validateEmailSearch, validateIdSearch }
