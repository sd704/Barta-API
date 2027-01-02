const express = require("express")
const { tokenAuth } = require("../middleware/tokenAuth")
const { userIdFormat, requireUserExists } = require("../middleware/userIdValidation")
const { validateIds } = require("../middleware/paramValidation")
const { pagination } = require("../middleware/pagination")
const { validateJournalQuery } = require("../middleware/journalQueryValidation")
const { validateCreateJournal, validateUpdateJournal } = require("../middleware/journalBodyValidation")
const { loadJournal, requireJournalAuthor, resolveJournalAccess } = require("../middleware/journalAccess")
const { getOwnJournals, getJournalCounts, getUserJournals, getJournal, createJournal, updateJournal, deleteJournal, getChapters, deleteChapter } = require("../controller/journalController")
const { readCursor } = require("../middleware/keysetCursor")
const { ownJournalSort, readerJournalSort } = require("../services/journalServices/journalSortService")
const journalRouter = express.Router()

const ownList = readCursor(req => ownJournalSort(req.journalQuery.sort))
// The user route shows your own list when the id is yours
const userList = readCursor(req => (req.userObj._id.equals(req.params.uid) ? ownJournalSort : readerJournalSort)(req.journalQuery.sort))

journalRouter.get("/api/journals",
    tokenAuth, validateJournalQuery, ownList, pagination, getOwnJournals)

journalRouter.get("/api/users/:uid/journals",
    tokenAuth, userIdFormat, validateJournalQuery, userList, requireUserExists, pagination, getUserJournals)

journalRouter.get("/api/journals/counts",
    tokenAuth, getJournalCounts)

journalRouter.post("/api/journals",
    tokenAuth, validateCreateJournal, createJournal)

journalRouter.get("/api/journals/:jid",
    tokenAuth, validateIds("jid"), loadJournal, resolveJournalAccess, getJournal)

journalRouter.patch("/api/journals/:jid",
    tokenAuth, validateIds("jid"), validateUpdateJournal, loadJournal, requireJournalAuthor, updateJournal)

journalRouter.delete("/api/journals/:jid",
    tokenAuth, validateIds("jid"), loadJournal, requireJournalAuthor, deleteJournal)

journalRouter.get("/api/journals/:jid/chapters",
    tokenAuth, validateIds("jid"), loadJournal, resolveJournalAccess, getChapters)

journalRouter.delete("/api/journals/:jid/chapters/:cid",
    tokenAuth, validateIds("jid", "cid"), loadJournal, requireJournalAuthor, deleteChapter)

module.exports = journalRouter