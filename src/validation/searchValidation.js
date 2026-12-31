const { normalizeId } = require("./objectIdValidation")
const { normalizeName } = require("../utils/nameSearchHelper")
const { SEARCH_TEXT_MIN, SEARCH_TEXT_MAX, SEARCH_FILTERS } = require("../utils/constant")

// A search text from the query string, for username and email searches. Returns the text.
const parseSearchText = (value, name) => {
    if (!value || typeof value !== "string") throw new Error(`Search query '${name}' required!`)
    return value
}

// The text of a name search. Returns it in lowercase, with single spaces.
const parseSearchName = (value) => {
    const text = normalizeName(parseSearchText(value, "username"))
    if (text.length < SEARCH_TEXT_MIN || text.length > SEARCH_TEXT_MAX) {
        throw new Error(`Search text must be ${SEARCH_TEXT_MIN} to ${SEARCH_TEXT_MAX} characters`)
    }
    return text
}

// The optional filter of a name search. null means everyone.
const parseSearchFilter = (value) => {
    if (value === undefined) return null
    if (!SEARCH_FILTERS.includes(value)) throw new Error(`filter must be one of: ${SEARCH_FILTERS.join(", ")}`)
    return value
}

// A user id from the query string. Returns the id in lowercase.
const parseSearchId = (value) => {
    if (!value) throw new Error("Search query 'id' required!")

    const id = normalizeId(value)
    if (!id) throw new Error("Invalid User ID")
    return id
}

module.exports = { parseSearchText, parseSearchName, parseSearchFilter, parseSearchId }
