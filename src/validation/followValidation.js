const { FOLLOW_DECISIONS } = require("../utils/constant")
const { isPlainObject } = require("./commonValidation")

// Body for setting a Follow status. Other fields are ignored. Returns { status }.
const parseFollowDecision = (body) => {
    if (!isPlainObject(body)) throw new Error("Request body must be an object")
    if (body.status === "pending") throw new Error("pending is assigned automatically and cannot be set manually")
    if (!FOLLOW_DECISIONS.includes(body.status)) throw new Error("status must be either active or rejected")

    return { status: body.status }
}

module.exports = { parseFollowDecision }
