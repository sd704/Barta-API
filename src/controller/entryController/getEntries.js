const { Entry } = require("../../model/entry")
const { readableEntryVisibilities } = require("../../policy/journalAccessPolicy")
const { cursorResponse } = require("../../utils/apiResponseHelper")
const { keyset, readKeysetPage } = require("../../utils/keysetHelper")
const { withReactionFlags } = require("../../services/engagementServices/reactionService")

// Newest first
const entrySort = keyset("entries", [["createdAt", -1, "date"], ["_id", -1, "id"]])

// For GET "/api/journals/:jid/entries". Entry body is omitted, GET "/api/entries/:eid" has it.
const getEntries = async (req, res) => {
    const query = { journalId: req.journal._id }
    const visibility = readableEntryVisibilities(req.journalAccess)

    if (visibility) {
        query.visibility = { $in: visibility }
    }

    const [{ data: entries, nextCursor }, total] = await Promise.all([
        readKeysetPage({ model: Entry, filter: query, ...req.list, limit: req.pagination.limit, select: "-body" }),
        req.list.cursor ? undefined : Entry.countDocuments(query)
    ])

    res.status(200).json(cursorResponse(
        "Journal entries retrieved successfully",
        await withReactionFlags(entries, req.userObj._id, req.journalAccess.isAuthor),
        nextCursor,
        { total }
    ))
}

module.exports = { getEntries, entrySort }
