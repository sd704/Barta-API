const { refreshJournalSummary } = require("../../services/journalSummaryService")
const { notifyJournalFollowersOfEntry } = require("../../services/notificationWriteService")
const { runNotification } = require("../../services/notificationHelpers")
const { updateEntryInJournal } = require("../../services/entryServices/entryUpdateService")

// For PATCH "/api/entries/:eid", Journal Author only
const updateEntry = async (req, res) => {
    const { entry: updatedEntry, previousVisibility } = await updateEntryInJournal({
        journalId: req.journal._id,
        entryId: req.entry._id,
        authorId: req.userObj._id,
        body: req.validatedBody,
        currentVisibility: req.entry.visibility
    })

    // If visibility change changes access, update followers.
    // Followers who can read it now, and never had it, are told once. Followers who lost access are handled when they read the list.
    if (updatedEntry.visibility !== previousVisibility) {
        runNotification(() => notifyJournalFollowersOfEntry(updatedEntry._id))
    }

    await refreshJournalSummary(req.journal._id) // After commit. A failed transaction throws before this line. A summary failure keeps the old summary.
    res.status(200).json({ message: "Entry updated successfully", data: updatedEntry })
}

module.exports = { updateEntry }
