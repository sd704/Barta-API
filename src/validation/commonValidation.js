const { COVER_PATTERN, MAX_COVER_LENGTH } = require("../utils/constant")

// Data validation only. Every function here takes a value and returns the checked value, or throws an Error with a message for the client.
// None of them touch req, res or next, so they work in a middleware, a controller or a service.

// JSON object verification
const isPlainObject = value =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype // Filters out things that are typeof "object" but not object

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

module.exports = {
    isPlainObject,
    cleanString,
    validateBoolean,
    validateNumber,
    validateCover
}
