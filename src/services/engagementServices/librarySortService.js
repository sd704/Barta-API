const { keyset } = require("../../utils/keysetHelper")
const { NAME_COLLATION } = require("../../utils/constant")

// activeAt is added by the query: the last entry date, or the last change for a journal without entries
const JOURNAL_KEYS = {
    active: [["activeAt", -1, "date"], ["_id", -1, "id"]],
    created: [["createdAt", -1, "date"], ["_id", -1, "id"]],
    alpha: [["title", 1, "string"], ["_id", 1, "id"]]
}

// newest and oldest are the entry's date, alpha is its title
const BOOKMARK_KEYS = {
    newest: [["createdAt", -1, "date"], ["_id", -1, "id"]],
    oldest: [["createdAt", 1, "date"], ["_id", 1, "id"]],
    alpha: [["title", 1, "string"], ["_id", 1, "id"]]
}

const collationOf = (sort) => sort === "alpha" ? NAME_COLLATION : undefined // By title, ignoring capitals

const followedJournalSort = (sort) => keyset(`library-journals:${sort}`, JOURNAL_KEYS[sort], collationOf(sort))

const bookmarkSort = (sort) => keyset(`bookmarks:${sort}`, BOOKMARK_KEYS[sort], collationOf(sort))

// The folders of the Library are always in journal title order
const folderSort = keyset("folders", [["title", 1, "string"], ["_id", 1, "id"]], NAME_COLLATION)

module.exports = { followedJournalSort, bookmarkSort, folderSort }
