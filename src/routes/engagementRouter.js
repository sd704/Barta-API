const express = require("express")
const { tokenAuth } = require("../middleware/tokenAuth")
const { validateIds } = require("../middleware/paramValidation")
const { pagination } = require("../middleware/pagination")
const { validateLibraryJournalsQuery, validateLibraryBookmarksQuery, validateFollowerQuery, validateFollowDecision } = require("../middleware/engagementValidation")
const { loadJournal, requireJournalAuthor, rejectJournalAuthor, resolveJournalAccess, requireEntriesAccess, loadEntryJournal, requireEntryReadAccess } = require("../middleware/journalAccess")
const { followJournal, unfollowJournal, getFollowers, reviewFollower, approveAllFollowers, likeEntry, unlikeEntry, saveEntry, unsaveEntry, getFollowedJournals, getSavedEntries, getLibraryCounts } = require("../controller/engagementController")
const { readCursor } = require("../middleware/keysetCursor")
const { followedJournalSort, bookmarkSort, folderSort } = require("../services/engagementServices/librarySortService")
const { followerSort } = require("../services/engagementServices/followerListService")
const REJECT_MSG = txt => `You cannot ${txt} your own journal`
const engagementRouter = express.Router()

const followerList = readCursor(() => followerSort)
const libraryJournalList = readCursor(req => followedJournalSort(req.query.sort || "active"))
const bookmarkList = readCursor(req => req.query.groupBy ? folderSort : bookmarkSort(req.query.sort || "newest"))

const reactionGuards = [
    loadEntryJournal,
    rejectJournalAuthor("You cannot like or save your own entry"),
    resolveJournalAccess,
    requireEntriesAccess,
    requireEntryReadAccess
]

engagementRouter.post("/api/journals/:jid/follow",
    tokenAuth, validateIds("jid"), loadJournal, rejectJournalAuthor(REJECT_MSG("follow")), resolveJournalAccess, followJournal)

engagementRouter.delete("/api/journals/:jid/follow",
    tokenAuth, validateIds("jid"), loadJournal, rejectJournalAuthor(REJECT_MSG("unfollow")), unfollowJournal)

engagementRouter.get("/api/journals/:jid/followers",
    tokenAuth, validateIds("jid"), validateFollowerQuery, followerList, loadJournal, resolveJournalAccess, pagination, getFollowers)

engagementRouter.patch("/api/journals/:jid/followers/:uid",
    tokenAuth, validateIds("jid", "uid"), validateFollowDecision, loadJournal, requireJournalAuthor, reviewFollower)

engagementRouter.patch("/api/journals/:jid/approveAll",
    tokenAuth, validateIds("jid"), loadJournal, requireJournalAuthor, approveAllFollowers)

engagementRouter.post("/api/entries/:eid/like",
    tokenAuth, validateIds("eid"), ...reactionGuards, likeEntry)

engagementRouter.delete("/api/entries/:eid/like",
    tokenAuth, validateIds("eid"), ...reactionGuards, unlikeEntry)

engagementRouter.post("/api/entries/:eid/save",
    tokenAuth, validateIds("eid"), ...reactionGuards, saveEntry)

engagementRouter.delete("/api/entries/:eid/save",
    tokenAuth, validateIds("eid"), ...reactionGuards, unsaveEntry)

engagementRouter.get("/api/library/journals",
    tokenAuth, validateLibraryJournalsQuery, libraryJournalList, pagination, getFollowedJournals)

engagementRouter.get("/api/library/bookmarks",
    tokenAuth, validateLibraryBookmarksQuery, bookmarkList, pagination, getSavedEntries)

engagementRouter.get("/api/library/counts",
    tokenAuth, getLibraryCounts)

module.exports = engagementRouter

