const validator = require("validator")
const { ALLOWED_UPDATES, USER_NAME_MAX, PASSWORD_MIN, PASSWORD_MAX, USER_ABOUT_MAX, USER_DESCRIPTION_MAX, AGE_MIN, AGE_MAX, GENDERS } = require("../utils/constant")
const { isPlainObject } = require("./commonValidation")

const PASSWORD_RULES = { minLength: PASSWORD_MIN, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 1 }
const NAME_FIELDS = ["firstName", "lastName"]
const TEXT_LIMITS = { firstName: USER_NAME_MAX, lastName: USER_NAME_MAX, about: USER_ABOUT_MAX, description: USER_DESCRIPTION_MAX }

// One sent profile field. Returns the cleaned value, or null when the client clears an optional field.
// null on a name is rejected. Names are also required to be non-blank.
const profileValue = (field, value) => {
    const required = NAME_FIELDS.includes(field)

    if (value === null) {
        if (required) throw new Error(`${field} is required`)
        return null
    }

    if (field === "age") {
        if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("age must be a number")
        if (!Number.isInteger(value)) throw new Error("age must be a whole number")
        if (value < AGE_MIN) throw new Error(`age must be at least ${AGE_MIN}`)
        if (value > AGE_MAX) throw new Error(`age cannot exceed ${AGE_MAX}`)
        return value
    }

    if (typeof value !== "string") throw new Error(`${field} must be a string`)
    const cleaned = value.trim()

    if (field === "gender") {
        const gender = cleaned.toLowerCase()
        if (!GENDERS.includes(gender)) throw new Error(`Invalid gender: ${gender}`)
        return gender
    }

    if (required && !cleaned) throw new Error(`${field} is required`)

    const max = TEXT_LIMITS[field]
    if (max && cleaned.length > max) throw new Error(`${field} cannot exceed ${max} characters`)
    return cleaned
}

// email and password as non-empty strings. Shared by signup and login.
const readCredentials = body => {
    const { email, password } = isPlainObject(body) ? body : {}
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
        throw new Error("Email and password required")
    }
    return { email, password }
}

// Signup body. Returns { ...profile, email, password }. A null optional field is left out.
const parseSignupBody = (body) => {
    if (!isPlainObject(body)) throw new Error("Request body must be an object")
    const { email, password } = readCredentials(body)

    // Checked on the plain password. The schema validator only sees the bcrypt hash, which always passes.
    // Signup only, so an older and longer password can still log in.
    if (password.length > PASSWORD_MAX || !validator.isStrongPassword(password, PASSWORD_RULES)) {
        throw new Error(`Password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters long with uppercase, lowercase, number, and symbol`)
    }

    const profile = {}
    for (const field of ALLOWED_UPDATES) {
        if (body[field] === undefined) {
            if (NAME_FIELDS.includes(field)) throw new Error(`${field} is required`)
            continue
        }

        const value = profileValue(field, body[field])
        if (value !== null) profile[field] = value // null leaves the optional field unset
    }

    return { ...profile, email, password }
}

// Profile update body. Returns the sent profile fields and settings, cleaned. null means clear.
// email, password, and other fields are ignored.
const parseProfileUpdateBody = (body) => {
    if (!isPlainObject(body)) throw new Error("Request body must be an object")

    const updates = {}
    for (const field of ALLOWED_UPDATES) {
        if (body[field] !== undefined) updates[field] = profileValue(field, body[field])
    }

    // A setting is on or off, so null is rejected too
    const toasts = body.notificationToasts
    if (toasts !== undefined) {
        if (typeof toasts !== "boolean") throw new Error("notificationToasts must be true or false")
        updates.notificationToasts = toasts
    }

    return updates
}

module.exports = { parseSignupBody, parseProfileUpdateBody, readCredentials }
