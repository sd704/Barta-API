const { normalizeEntryBody } = require("../validation/entryValidation")

// For POST "/api/journals/:jid/entries"
const validateCreateEntry = (req, res, next) => {
    try {
        req.validatedBody = normalizeEntryBody(req.body, true)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// For PATCH "/api/entries/:eid"
const validateUpdateEntry = (req, res, next) => {
    try {
        req.validatedBody = normalizeEntryBody(req.body, false)
        if (!Object.keys(req.validatedBody).length) return res.status(400).json({ message: "No valid fields supplied" })
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = {
    validateCreateEntry,
    validateUpdateEntry
}
