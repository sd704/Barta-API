const { COMMENT_TEXT_MAX } = require("../utils/constant")
const { normalizeId } = require("./objectIdValidation")
const { isPlainObject, cleanString } = require("./commonValidation")

// The journal or entry a comment list or a new comment belongs to. source is the query or the body.
// Exactly one journalId or entryId is required. Returns { journalId } or { entryId }, in lowercase.
const parseCommentTarget = (source) => {
    const { journalId, entryId } = source
    if (journalId !== undefined && entryId !== undefined) throw new Error("Send journalId or entryId, not both")
    if (journalId === undefined && entryId === undefined) throw new Error("journalId or entryId is required")

    if (journalId !== undefined) {
        const normalizedJournalId = normalizeId(journalId)
        if (!normalizedJournalId) throw new Error("Invalid journalId")
        return { journalId: normalizedJournalId }
    }

    const normalizedEntryId = normalizeId(entryId)
    if (!normalizedEntryId) throw new Error("Invalid entryId")
    return { entryId: normalizedEntryId }
}

// Comment body is { text }. Other fields are ignored. Returns { text }.
const parseCommentText = (body) => {
    if (!isPlainObject(body)) throw new Error("Request body must be an object")

    return { text: cleanString(body.text, "text", { required: true, max: COMMENT_TEXT_MAX }) }
}

// Body for a comment visibility change. Returns { isHidden }.
const parseCommentHide = (body) => {
    if (!isPlainObject(body)) throw new Error("Request body must be an object")
    if (typeof body.isHidden !== "boolean") throw new Error("isHidden must be a boolean")

    return { isHidden: body.isHidden }
}

module.exports = {
    parseCommentTarget,
    parseCommentText,
    parseCommentHide
}
