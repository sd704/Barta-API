const { normalizeId } = require("./objectIdValidation")

// A search text from the query string, for username and email searches. Returns the text.
const parseSearchText = (value, name) => {
    if (!value || typeof value !== "string") throw new Error(`Search query '${name}' required!`)
    return value
}

// A user id from the query string. Returns the id in lowercase.
const parseSearchId = (value) => {
    if (!value) throw new Error("Search query 'id' required!")

    const id = normalizeId(value)
    if (!id) throw new Error("Invalid User ID")
    return id
}

module.exports = { parseSearchText, parseSearchId }
