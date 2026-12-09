const { parseSearchText, parseSearchId } = require("../validation/searchValidation")

// Express 5 parses req.query again on every read, so the checked value is stored on req.searchQuery.

// Reads one search value with a parser and stores it, or sends the 400.
const readSearch = (field, parse) => (req, res, next) => {
    try {
        req.searchQuery = { [field]: parse(req.query[field]) }
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// GET /api/search/username
const validateNameSearch = readSearch("username", value => parseSearchText(value, "username"))

// GET /api/search/email
const validateEmailSearch = readSearch("email", value => parseSearchText(value, "email"))

// GET /api/search/id. The id is lowercase from here on.
const validateIdSearch = readSearch("id", parseSearchId)

module.exports = { validateNameSearch, validateEmailSearch, validateIdSearch }
