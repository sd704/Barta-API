const { User } = require("../../model/user")
const { AUTHOR_CARD_FIELDS } = require("../../utils/constant")
const { buildJournalView } = require("../../services/journalServices/journalViewService")

// For GET "/api/journals/:jid"
const getJournal = async (req, res) => {
    const { followStatus, isSubscriber, isFriend } = req.journalAccess

    const [journal, author] = await Promise.all([
        buildJournalView(req.journal.toObject(), req.journalAccess, req.userObj._id), // Access is Full, Preview or Teaser
        User.findById(req.journal.authorId).select(AUTHOR_CARD_FIELDS).lean()
    ])

    journal.author = author // Null when the account is gone
    journal.viewer = { followStatus, isSubscriber, isFriend } // How the reader relates to this journal and its author. Null and false for the author.

    res.status(200).json({ message: "Journal retrieved successfully", data: journal })
}

module.exports = { getJournal }
