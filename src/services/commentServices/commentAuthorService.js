const { PUBLIC_PROFILE_FIELDS } = require("../../utils/constant")

// Populate option for the commenter card. Names, picture, and about. Email and password are never loaded.
// populate runs one extra User query for the whole page, not one query per comment.
const AUTHOR_POPULATE = { path: "author", select: PUBLIC_PROFILE_FIELDS }

module.exports = { AUTHOR_POPULATE }
