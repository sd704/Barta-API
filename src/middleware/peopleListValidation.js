const { decodeNameCursor } = require("../utils/cursorHelper")

// GET /api/connections/* lists, ?before=&limit=. before is checked here, limit comes from the pagination middleware. Unknown query fields are ignored.
const validatePeopleCursor = (req, res, next) => {
    try {
        req.peopleCursor = req.query.before === undefined ? null : decodeNameCursor(req.query.before)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = { validatePeopleCursor }
