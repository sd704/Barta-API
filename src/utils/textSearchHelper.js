const { LIST_SEARCH_MAX } = require("./constant")

// The search text is plain text, not a pattern
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Matches a field that holds the text anywhere, ignoring case
const containsText = (text) => new RegExp(escapeRegex(text), "i")

// The optional ?search= of a list. Returns the trimmed text, or null for none.
const parseListSearch = (value) => {
    if (value === undefined) return null
    if (typeof value !== "string" || value.trim().length > LIST_SEARCH_MAX) {
        throw new Error(`search must be a text of at most ${LIST_SEARCH_MAX} characters`)
    }
    return value.trim() || null
}

module.exports = { escapeRegex, containsText, parseListSearch }
