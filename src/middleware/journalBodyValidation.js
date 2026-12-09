const { normalizeJournalBody } = require("../validation/journalBodyValidation")

// For POST "/api/journals"
const validateCreateJournal = (req, res, next) => {
    try {
        req.validatedBody = normalizeJournalBody(req.body, true)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// For PATCH "/api/journals/:jid"
const validateUpdateJournal = (req, res, next) => {
    try {
        req.validatedBody = normalizeJournalBody(req.body, false)
        if (!Object.keys(req.validatedBody).length) return res.status(400).json({ message: "No valid fields supplied" })
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = {
    validateCreateJournal,
    validateUpdateJournal
}
