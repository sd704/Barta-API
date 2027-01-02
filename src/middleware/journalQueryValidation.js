const { parseJournalQuery } = require("../validation/journalQueryValidation")

// For GET "/api/journals" and GET "/api/users/:uid/journals"
const validateJournalQuery = (req, res, next) => {
    try {
        req.journalQuery = parseJournalQuery(req.query)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = { validateJournalQuery }
