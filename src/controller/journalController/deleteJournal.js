const { runNotification } = require("../../services/notificationHelpers")
const { deleteJournalWithData, notifyJournalRemoval } = require("../../services/journalServices/journalDeleteService")

// For DELETE "/api/journals/:jid"
const deleteJournal = async (req, res) => {
    const journalId = req.journal._id
    const authorId = req.userObj._id

    const followerIds = await deleteJournalWithData({ journalId, authorId })

    // The title and the author's name are copied. The notice does not point at the deleted journal.
    const journalTitle = req.journal.title
    const authorName = req.userObj.fullName

    runNotification(() => notifyJournalRemoval({ journalId, authorId, journalTitle, authorName, followerIds }))

    res.status(200).json({ message: "Journal and all associated data deleted successfully" })
}

module.exports = { deleteJournal }
