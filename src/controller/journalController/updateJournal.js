const { refreshJournalSummary } = require("../../services/journalSummaryService")
const { applyJournalUpdate } = require("../../services/journalServices/journalUpdateService")
const { notifyAfterUpdate } = require("../../services/journalServices/journalUpdateNotificationService")

// For PATCH "/api/journals/:jid"
const updateJournal = async (req, res) => {
    // Summary input is the journal text plus chapter titles and order. Visibility and comments do not change that text.
    const refreshSummary = ["chapters", "title", "about", "category", "progress"]
        .some(field => req.validatedBody[field] !== undefined)

    const { journal, becameCompleted, visibilityChange, changes } = await applyJournalUpdate({
        journalId: req.journal._id,
        authorId: req.userObj._id,
        body: req.validatedBody
    })

    notifyAfterUpdate({
        journalId: req.journal._id,
        authorId: req.userObj._id,
        becameCompleted,
        visibilityChange,
        changes,
        wentPublic: req.validatedBody.visibility === "public"
    })

    // After commit. A failed update throws before this line, so a rejected patch does not call the summary API.
    // Waits for the new summary so the response has it. If the summary fails, data keeps the old aiSummary.
    if (refreshSummary) {
        const summary = await refreshJournalSummary(req.journal._id)
        if (summary) {
            journal.aiSummary = summary
        }
    }

    res.status(200).json({ message: "Journal updated successfully", data: journal })
}

module.exports = { updateJournal }
