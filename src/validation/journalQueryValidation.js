const { JOURNAL_SORTS, JOURNAL_STATUSES } = require("../utils/constant")

// For the journal lists: status and sort. Page and limit are handled by the pagination middleware. Unknown query fields are ignored.
// Returns { sort }.
const parseJournalQuery = (query) => {
    // Default is "pinned" first, then "most recently updated"
    const sort = query.sort || "updated"
    if (!JOURNAL_SORTS.includes(sort)) throw new Error("Invalid sort value")

    // Journal "status" validation
    if (query.status && !JOURNAL_STATUSES.includes(query.status)) throw new Error("Invalid journal status")

    return { sort }
}

module.exports = { parseJournalQuery }
