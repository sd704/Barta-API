const { Journal } = require("../model/journal")
const { loadAccessFlagsForJournal } = require("../services/journalReaderContextHelper")
const { loadEntryWithJournal } = require("../services/entryLoaderHelper")
const { resolveAccessMode, canReadEntryWithAccess } = require("../policy/journalAccessPolicy")

// Load Journal from DB for Routes with :jid
const loadJournal = async (req, res, next) => {
    const journal = await Journal.findById(req.params.jid)
    if (!journal) return res.status(404).json({ message: "Journal does not exist" })
    req.journal = journal // Pass Journal object to next middleware/controller
    next()
}

// The access of someone who is not the author. Null when the journal is hidden from them: private, blocked, or friends-only and not a friend.
const findReaderAccess = async (journal, userId) => {
    // DB operation: 3 lookups [block/friend, follow is active?, payment]
    const flags = await loadAccessFlagsForJournal(userId, journal)
    if (flags.isBlocked) return null

    const mode = resolveAccessMode(journal, flags)
    return mode === "hidden" ? null : { mode, isAuthor: false, ...flags }
}

// For Routes that require Author access.
// A 403 tells the caller that the journal or entry exists, so what they cannot see answers 404, the same as reading it.
const requireJournalAuthor = async (req, res, next) => {
    if (req.journal.authorId.equals(req.userObj._id)) return next()

    const access = await findReaderAccess(req.journal, req.userObj._id)
    if (!access) return res.status(404).json({ message: "Journal does not exist" })
    if (req.entry && !canReadEntryWithAccess(req.entry, access)) return res.status(404).json({ message: "Entry does not exist" })

    return res.status(403).json({ message: "Only the journal author can perform this action" })
}

// Give access based on specific user
const resolveJournalAccess = async (req, res, next) => {
    const journal = req.journal
    const userId = req.userObj._id

    // Logged In user is Author, Author has full access
    if (journal.authorId.equals(userId)) {
        req.journalAccess = { mode: "full", isAuthor: true, isFriend: false, isFollower: false, followStatus: null, isSubscriber: false }
        return next()
    }

    const access = await findReaderAccess(journal, userId)
    if (!access) return res.status(404).json({ message: "Journal does not exist" })

    req.journalAccess = access
    next()
}

// Must run after "resolveJournalAccess"
const requireEntriesAccess = (req, res, next) => {
    if (req.journalAccess.mode === "full") {
        return next()
    }
    return res.status(403).json({ message: "Entries are hidden for this journal" })
}

// For Routes with only :eid. The entry stores the journal it belongs to.
// Sets req.entry and req.journal, so the access checks after it work the same as on Routes with :jid
const loadEntryJournal = async (req, res, next) => {
    const { entry, journal } = await loadEntryWithJournal(req.params.eid)
    if (!entry) return res.status(404).json({ message: "Entry does not exist" })
    if (!journal) return res.status(404).json({ message: "Journal does not exist" })

    req.entry = entry
    req.journal = journal
    next()
}

// Hide Entry if no access, after entry document is loaded (we need entry doc to check access)
// Must run after "loadEntryJournal" and "resolveJournalAccess"
const requireEntryReadAccess = (req, res, next) => {
    if (!canReadEntryWithAccess(req.entry, req.journalAccess)) {
        return res.status(404).json({ message: "Entry does not exist" })
    }
    next()
}

// For Routes that Author cannot access, e.g. like, follow, save
const rejectJournalAuthor = (message) => (req, res, next) => {
    if (req.journal.authorId.equals(req.userObj._id)) return res.status(403).json({ message })
    next()
}

module.exports = {
    loadJournal,
    requireJournalAuthor,
    resolveJournalAccess,
    requireEntriesAccess,
    loadEntryJournal,
    requireEntryReadAccess,
    rejectJournalAuthor
}

