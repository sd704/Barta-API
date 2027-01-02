const { keyset } = require("../../utils/keysetHelper")
const { containsText } = require("../../utils/textSearchHelper")
const { NAME_COLLATION } = require("../../utils/constant")

// For sorting using query
const SORT_KEYS = {
    updated: [["lastEntryAt", -1, "date"], ["updatedAt", -1, "date"], ["_id", -1, "id"]],
    alpha: [["title", 1, "string"], ["_id", 1, "id"]],
    created: [["createdAt", -1, "date"], ["_id", -1, "id"]],
    manual: [["order", 1, "number"], ["createdAt", 1, "date"], ["_id", 1, "id"]]
}

const collationOf = (sort) => sort === "alpha" ? NAME_COLLATION : undefined // By title, ignoring capitals

// The author's own list: pinned journals come first under every sort
const ownJournalSort = (sort) => keyset(`journals:${sort}`, [["pinned", -1, "boolean"], ...SORT_KEYS[sort]], collationOf(sort))

// Pinned is the author's own ordering. Readers neither see it nor get journals sorted by it.
const readerJournalSort = (sort) => keyset(`user-journals:${sort}`, SORT_KEYS[sort], collationOf(sort))

// The condition a search adds: the text is in the title, the about text or the category
const journalTextFilter = (text) => {
    const pattern = containsText(text)
    return { $or: [{ title: pattern }, { about: pattern }, { category: pattern }] }
}

module.exports = { ownJournalSort, readerJournalSort, journalTextFilter }
