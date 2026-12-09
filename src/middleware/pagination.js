const { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } = require("../utils/constant")

const readNumber = value => (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : NaN)

const parsePage = value => {
    const page = readNumber(value)
    return Number.isSafeInteger(page) && page >= 1 ? page : 1
}

const parseLimit = value => {
    const limit = readNumber(value)
    if (!Number.isInteger(limit) || limit < 1) return DEFAULT_PAGE_LIMIT
    return Math.min(limit, MAX_PAGE_LIMIT)
}

const pagination = (req, res, next) => {
    const page = parsePage(req.query.page)
    const limit = parseLimit(req.query.limit)
    const skip = Math.min((page - 1) * limit, Number.MAX_SAFE_INTEGER)
    req.pagination = { page, limit, skip }

    next()
}

module.exports = { pagination }