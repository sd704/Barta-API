const { parseSignupBody, parseProfileUpdateBody, readCredentials } = require("../validation/userValidation")

// POST /api/users. req.validatedBody is { email, password, ...profile }. A null optional field is left out.
const validateSignup = (req, res, next) => {
    try {
        req.validatedBody = parseSignupBody(req.body)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// PATCH /api/users. req.validatedBody holds the sent profile fields, cleaned. null means clear.
const validateProfileUpdate = (req, res, next) => {
    try {
        req.validatedBody = parseProfileUpdateBody(req.body)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// POST /api/auth/login. Express 5 leaves req.body undefined when no JSON body was sent.
const validateLogin = (req, res, next) => {
    try {
        req.validatedBody = readCredentials(req.body)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

module.exports = { validateSignup, validateProfileUpdate, validateLogin }
