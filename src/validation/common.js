const { normalizeId } = require("../utils/objectId")
const { COVER_PATTERN, MAX_COVER_LENGTH, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, DEFAULT_LIST_LIMIT } = require("../utils/constant")
const ID_LABELS = { jid: "Journal ID", eid: "Entry ID", cid: "Chapter ID", uid: "User ID", commentId: "Comment ID", nid: "Notification ID" }

// JSON object verification
const isPlainObject = value =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype // Filters out things that are typeof "object" but not object

// Returns an error message listing the fields that are not allowed, or null when there are none
const rejectExtraFields = (object, allowedFields) => {
    const extras = Object.keys(object).filter(key => !allowedFields.includes(key))
    return extras.length ? `Unsupported field(s): ${extras.join(", ")}` : null
}

// String validation
const cleanString = (value, field, { required = false, max } = {}) => {
    if (value === undefined) {
        if (required) throw new Error(`${field} is required`) // Throw error if string is "required" but undefined
        return undefined // Its fine if not "required"
    }

    if (typeof value !== "string") throw new Error(`${field} must be a string`)

    const cleaned = value.trim()
    if (required && !cleaned) throw new Error(`${field} is required`)
    if (max && cleaned.length > max) throw new Error(`${field} cannot exceed ${max} characters`)
    return cleaned
}

const validateBoolean = (value, field) => {
    if (value !== undefined && typeof value !== "boolean") throw new Error(`${field} must be a boolean`)
}

const validateNumber = (value, field, min, max) => {
    if (value !== undefined && (!Number.isFinite(value) || value < min || value > max)) {
        throw new Error(`${field} must be between ${min} and ${max}`)
    }
}

// Validate Image data
const validateCover = value => {
    if (value === undefined || value === null || value === "") return value
    if (typeof value !== "string") throw new Error("cover must be an image")
    if (value.length > MAX_COVER_LENGTH) throw new Error("cover image is too large") // Image size check
    if (!COVER_PATTERN.test(value.trim())) {
        throw new Error("cover must be a base64-encoded PNG, JPEG, or WebP image") // Image type check
    }
    return value.trim()
}

// We can pass any no. of IDs to this function
// To be used as a middleware, so (req, res, next)
// A valid id is rewritten to lowercase in req.params, so everything after this sees one form of the id.
const validateIds = (...idList) => {
    return (req, res, next) => {
        for (const id of idList) {
            const normalized = normalizeId(req.params[id])

            // Reject request if any ID fails
            if (!normalized) return res.status(400).json({ message: `Invalid ${ID_LABELS[id] || id}` })
            req.params[id] = normalized
        }
        next()
    }
}

// Reads page and limit from a query. Throws an Error for a bad value, so call it inside a try/catch that sends the 400.
const parsePagination = (query, { defaultLimit = DEFAULT_PAGE_LIMIT, maxLimit = MAX_PAGE_LIMIT } = {}) => {
    const page = query.page === undefined ? 1 : Number(query.page)
    const limit = query.limit === undefined ? defaultLimit : Number(query.limit)

    if (!Number.isInteger(page) || page < 1) throw new Error("page must be a positive integer")
    if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) throw new Error(`limit must be between 1 and ${maxLimit}`)

    return { page, limit, skip: (page - 1) * limit }
}

// Middleware for list routes: only the allowed query fields, optional enum checks, then page and limit into req.pagination.
// enums is { field: [allowedValues, message] }. A field that was not sent is not checked.
const validateListQuery = ({ allowed, enums = {}, defaultLimit }) => (req, res, next) => {
    try {
        const unknown = rejectExtraFields(req.query, allowed)
        if (unknown) throw new Error(unknown)

        for (const [field, [values, message]] of Object.entries(enums)) {
            if (req.query[field] !== undefined && !values.includes(req.query[field])) throw new Error(message)
        }

        req.pagination = parsePagination(req.query, { defaultLimit })
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// Only page and limit. For entry lists and reply lists.
const validatePageQuery = validateListQuery({ allowed: ["page", "limit"], defaultLimit: DEFAULT_LIST_LIMIT })

module.exports = {
    isPlainObject,
    rejectExtraFields,
    cleanString,
    validateBoolean,
    validateNumber,
    validateCover,
    validateIds,
    parsePagination,
    validateListQuery,
    validatePageQuery
}