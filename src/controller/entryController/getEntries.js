const { Entry } = require("../../model/entry")
const { readableEntryVisibilities } = require("../../policy/journalAccessPolicy")
const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { withReactionFlags } = require("../../services/engagementServices/reactionService")

// For GET "/api/journals/:jid/entries". Entry body is omitted, GET "/api/entries/:eid" has it.
const getEntries = async (req, res) => {
    const { page, limit, skip } = req.pagination
    const query = { journalId: req.journal._id }
    const visibility = readableEntryVisibilities(req.journalAccess)

    if (visibility) {
        query.visibility = { $in: visibility }
    }

    const [entries, total] = await Promise.all([
        Entry.find(query).select("-body").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Entry.countDocuments(query)
    ])

    res.status(200).json(paginatedResponse(
        "Journal entries retrieved successfully",
        await withReactionFlags(entries, req.userObj._id, req.journalAccess.isAuthor),
        total,
        page,
        limit
    ))
}

module.exports = { getEntries }
