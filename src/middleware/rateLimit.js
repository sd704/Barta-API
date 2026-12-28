const { rateLimit, ipKeyGenerator } = require("express-rate-limit")
const { RATE_LIMITS } = require("../utils/constant")

// The counts are kept in memory, so a restart clears them.

const waitText = resetTime => {
    const seconds = Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
    if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} minute${minutes === 1 ? "" : "s"}`
}

const createLimit = ({ windowMs, limit, action, ...options }) => rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7", // RateLimit and Retry-After headers
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ message: `Too many ${action}. Please try again in ${waitText(req.rateLimit.resetTime)}.` }),
    ...options
})

const ipKey = req => ipKeyGenerator(req.ip)

// Only failed logins count. Both run after validateLogin.
// Per email and network: stops guessing one account, without locking the owner out on another network.
const loginEmailLimit = createLimit({
    ...RATE_LIMITS.loginPerEmail,
    action: "failed login attempts",
    skipSuccessfulRequests: true,
    keyGenerator: req => `${ipKey(req)}|${req.validatedBody.email.trim().toLowerCase()}`
})

// Per network: stops trying one password on many accounts.
const loginNetworkLimit = createLimit({
    ...RATE_LIMITS.loginPerNetwork,
    action: "failed login attempts",
    skipSuccessfulRequests: true,
    keyGenerator: ipKey
})

// Runs after validateSignup, so a form mistake does not count.
const signupLimit = createLimit({ ...RATE_LIMITS.signup, action: "signup attempts", keyGenerator: ipKey })

// Runs after tokenAuth. All search routes share one count per user.
const searchLimit = createLimit({ ...RATE_LIMITS.search, action: "searches", keyGenerator: req => req.userObj._id.toString() })

module.exports = { loginLimits: [loginNetworkLimit, loginEmailLimit], signupLimit, searchLimit }
