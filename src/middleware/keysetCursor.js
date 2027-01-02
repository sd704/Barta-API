const { decodeKeyset } = require("../utils/keysetHelper")

// Reads ?before= for a cursor list and stores { spec, cursor } on req.list. limit comes from the pagination middleware.
// pickSpec(req) returns the sort of this request, so it runs after the query has been checked.
const readCursor = (pickSpec) => (req, res, next) => {
    const spec = pickSpec(req)
    try {
        req.list = { spec, cursor: req.query.before === undefined ? null : decodeKeyset(spec, req.query.before) }
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = { readCursor }
