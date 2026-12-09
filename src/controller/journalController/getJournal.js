const { buildJournalView } = require("../../services/journalServices/journalViewService")

// For GET "/api/journals/:jid"
const getJournal = async (req, res) => {
    const journal = await buildJournalView(req.journal.toObject(), req.journalAccess) // Access is Full, Preview or Teaser

    res.status(200).json({ message: "Journal retrieved successfully", data: journal })
}

module.exports = { getJournal }
