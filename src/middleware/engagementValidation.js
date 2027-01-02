const { FOLLOW_STATUSES, JOURNAL_STATUSES, ENTRY_TYPES, LIBRARY_JOURNAL_SORTS, BOOKMARK_SORTS } = require("../utils/constant")
const { isPlainObject } = require("../validation/commonValidation")
const { normalizeId } = require("../validation/objectIdValidation")
const { parseListSearch } = require("../utils/textSearchHelper")
const { parseFollowDecision } = require("../validation/followValidation")
const { parseCommentTarget, parseCommentText, parseCommentHide } = require("../validation/commentValidation")
const { validateQueryEnums } = require("./queryValidation")

// Runs a body parser, stores what it returns on req.validatedBody, or sends the 400.
const readBody = (parse) => (req, res, next) => {
    try {
        req.validatedBody = parse(req.body)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// The optional ?search=, stored on req.search
const validateListSearch = (req, res, next) => {
    try {
        req.search = parseListSearch(req.query.search)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// The optional ?journalId= of the saved entries, stored on req.bookmarkJournalId
const validateBookmarkJournal = (req, res, next) => {
    if (req.query.journalId === undefined) return next()

    req.bookmarkJournalId = normalizeId(req.query.journalId)
    if (!req.bookmarkJournalId) return res.status(400).json({ message: "Invalid Journal ID" })

    next()
}

// GET "/api/library/journals". status is the journal status, not the follow status.
const validateLibraryJournalsQuery = [
    validateQueryEnums({
        status: [JOURNAL_STATUSES, "Invalid journal status"],
        sort: [LIBRARY_JOURNAL_SORTS, "Invalid sort value"]
    }),
    validateListSearch
]

// GET "/api/library/bookmarks". type is the entry type.
const validateLibraryBookmarksQuery = [
    validateQueryEnums({
        type: [ENTRY_TYPES, "Invalid entry type"],
        sort: [BOOKMARK_SORTS, "Invalid sort value"],
        groupBy: [["journal"], "groupBy must be journal"]
    }),
    validateListSearch,
    validateBookmarkJournal
]

// For Journal follower list. status is the follow status.
const validateFollowerQuery = validateQueryEnums({ status: [FOLLOW_STATUSES, "status must be either pending or active"] })

// For setting Follow status, validate the status in req.body
const validateFollowDecision = readBody(parseFollowDecision)

// GET /api/comments. The target id is checked before the journal lookup.
const validateCommentListTarget = (req, res, next) => {
    try {
        req.commentTarget = parseCommentTarget(req.query)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// POST /api/comments. journalId or entryId comes from the body. text is checked after access.
const validateCommentTarget = (req, res, next) => {
    try {
        if (!isPlainObject(req.body)) throw new Error("Request body must be an object")
        req.commentTarget = parseCommentTarget(req.body)
        next()
    } catch (error) {
        return res.status(400).json({ message: error.message })
    }
}

// POST /api/comments. Body is { text, journalId } or { text, entryId }. The id was already checked.
const validateNewComment = readBody(parseCommentText)

// POST /api/comments/:commentId/replies
const validateCommentCreate = readBody(parseCommentText)

// PATCH /api/comments/:commentId
const validateCommentUpdate = readBody(parseCommentText)

// Validate req.body for Comment visibility change
const validateCommentHide = readBody(parseCommentHide)

module.exports = {
    validateLibraryJournalsQuery,
    validateLibraryBookmarksQuery,
    validateFollowerQuery,
    validateFollowDecision,
    validateCommentListTarget,
    validateCommentTarget,
    validateNewComment,
    validateCommentCreate,
    validateCommentUpdate,
    validateCommentHide
}
