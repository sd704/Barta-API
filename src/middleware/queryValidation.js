// Checks filter fields of a query against a list of allowed values. Not pagination, see middleware/pagination.js.
// enums is { field: [allowedValues, message] }. A field that was not sent is not checked. Unknown query fields are ignored.
const validateQueryEnums = (enums) => (req, res, next) => {
    for (const [field, [values, message]] of Object.entries(enums)) {
        if (req.query[field] !== undefined && !values.includes(req.query[field])) {
            return res.status(400).json({ message })
        }
    }
    next()
}

module.exports = { validateQueryEnums }
