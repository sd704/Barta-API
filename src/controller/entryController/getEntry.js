const { withReactionFlags } = require("../../services/engagementServices/reactionService")

// For GET "/api/entries/:eid"
// loadEntryJournal already fetched this entry, only the reader's like and bookmark are looked up here
const getEntry = async (req, res) => {
    const [entry] = await withReactionFlags([req.entry.toObject()], req.userObj._id, req.journalAccess.isAuthor)

    res.status(200).json({ message: "Entry retrieved successfully", data: entry })
}

module.exports = { getEntry }
