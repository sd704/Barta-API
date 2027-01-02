const { JOURNAL_SORTS, JOURNAL_STATUSES } = require("../utils/constant")
const { parseListSearch } = require("../utils/textSearchHelper")

// For the journal lists: status, sort and search. limit is handled by the pagination middleware, before by keysetCursor. Unknown query fields are ignored.
// Returns { sort, status, search }.
const parseJournalQuery = (query) => {
    // Default is "pinned" first, then "most recently updated"
    const sort = query.sort || "updated"
    if (!JOURNAL_SORTS.includes(sort)) throw new Error("Invalid sort value")

    // Journal "status" validation
    if (query.status && !JOURNAL_STATUSES.includes(query.status)) throw new Error("Invalid journal status")

    return { sort, status: query.status || null, search: parseListSearch(query.search) }
}

module.exports = { parseJournalQuery }
