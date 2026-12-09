// For GET "/api/entries/:eid"
// No DB call as loadEntryJournal already fetched this entry
const getEntry = async (req, res) => { res.status(200).json({ message: "Entry retrieved successfully", data: req.entry }) }

module.exports = { getEntry }
