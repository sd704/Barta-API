const { Journal } = require("../../model/journal")
const { commentsAllowedForVisibility } = require("../../policy/journalRules")
const { notifyJournalCreated } = require("../../services/notificationWriteService")
const { runNotification } = require("../../services/notificationHelpers")

// For POST "/api/journals"
const createJournal = async (req, res) => {
    const journalData = { ...req.validatedBody, authorId: req.userObj._id }
    const visibility = journalData.visibility || "private" // A new journal with no visibility is private.

    // Private with comments on was already rejected by validateCreateJournal.
    const commentsAllowed = commentsAllowedForVisibility(visibility, journalData.commentsAllowed)

    if (commentsAllowed === undefined) {
        delete journalData.commentsAllowed // Non-private journals keep the schema default when omitted.
    } else {
        journalData.commentsAllowed = commentsAllowed // Private stores false, overriding the schema default of true.
    }

    const journal = await Journal.create(journalData)

    if (visibility !== "private") {

        // Emit notification after the journal exists. People who pay this author are told once.
        runNotification(() => notifyJournalCreated({ journalId: journal._id, authorId: req.userObj._id }))
    }

    res.status(201).json({ message: "Journal created successfully", data: journal })
}

module.exports = { createJournal }
