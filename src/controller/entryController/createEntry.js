const { refreshJournalSummary } = require("../../services/journalSummaryService")
const { notifyJournalFollowersOfEntry } = require("../../services/notificationWriteService")
const { runNotification } = require("../../services/notificationHelpers")
const { createEntryInJournal } = require("../../services/entryServices/entryCreateService")

// For POST "/api/journals/:jid/entries", Journal Author only
const createEntry = async (req, res) => {
    const createdEntry = await createEntryInJournal({
        journalId: req.journal._id,
        authorId: req.userObj._id,
        body: req.validatedBody
    })

    // Notify the followers of this Journal that a new entry was added.
    runNotification(() => notifyJournalFollowersOfEntry(createdEntry._id))

    await refreshJournalSummary(req.journal._id) // After commit. A failed transaction throws before this line. A summary failure keeps the old summary.
    res.status(201).json({ message: "Entry created successfully", data: createdEntry })
}

module.exports = { createEntry }
