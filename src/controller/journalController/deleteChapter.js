const { refreshJournalSummary } = require("../../services/journalSummaryService")
const { retract } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { deleteChapterWithEntries } = require("../../services/journalServices/chapterDeleteService")

// For DELETE "/api/journals/:jid/chapters/:cid"
const deleteChapter = async (req, res) => {
    const journalId = req.journal._id

    const deletedEntryIds = await deleteChapterWithEntries({
        journalId,
        chapterId: req.params.cid,
        authorId: req.userObj._id
    })

    if (deletedEntryIds.length) {

        // Delete entrys from notification and Emit to users
        runNotification(() => retract({ entryId: { $in: deletedEntryIds } }))
    }

    await refreshJournalSummary(journalId) // After commit. A failed transaction throws before this line. A summary failure keeps the old summary.
    res.status(200).json({ message: "Chapter and all associated entries deleted successfully" })
}

module.exports = { deleteChapter }
