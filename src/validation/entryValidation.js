const { normalizeId } = require("./objectIdValidation")
const { VISIBILITIES, ENTRY_TYPES, CHAPTER_TITLE_MAX, ENTRY_TITLE_MAX, ENTRY_PREVIEW_MAX, ENTRY_BODY_MAX, ENTRY_MOOD_MAX,
    TAG_MAX_LENGTH, MAX_TAGS, PROGRESS_MIN, PROGRESS_MAX } = require("../utils/constant")
const { isPlainObject, cleanString, validateBoolean, validateNumber, validateCover } = require("./commonValidation")

// For create/update entry. Unknown fields are ignored, only the fields read below end up in "normalized".
// "progress" is read on create only (it is saved in Journal), so it is ignored on update.
const normalizeEntryBody = (body, creating) => {
    if (!isPlainObject(body)) throw new Error("Request body must be an object")

    const normalized = {}

    // Reject if no Chapter ID
    if (body.chapterId !== undefined) {
        const chapterId = normalizeId(body.chapterId)
        if (!chapterId) throw new Error("Invalid chapterId")
        normalized.chapterId = chapterId
    }

    // Create new Chapter
    if (body.newChapter !== undefined) {
        normalized.newChapter = cleanString(body.newChapter, "newChapter", { required: true, max: CHAPTER_TITLE_MAX })
    }

    // Chapter required
    if (creating && !normalized.chapterId && !normalized.newChapter) {
        throw new Error("chapterId or newChapter is required")
    }

    // Entry types required
    if (body.type !== undefined) {
        if (!ENTRY_TYPES.includes(body.type)) throw new Error("Invalid entry type")
        normalized.type = body.type
    } else if (creating) {
        throw new Error("type is required")
    }

    const title = cleanString(body.title, "title", { required: creating || body.title !== undefined, max: ENTRY_TITLE_MAX })
    const preview = cleanString(body.preview, "preview", { required: creating || body.preview !== undefined, max: ENTRY_PREVIEW_MAX })
    const entryBody = cleanString(body.body, "body", { max: ENTRY_BODY_MAX })
    const mood = cleanString(body.mood, "mood", { max: ENTRY_MOOD_MAX })

    if (title !== undefined) normalized.title = title
    if (preview !== undefined) normalized.preview = preview
    if (entryBody !== undefined) normalized.body = entryBody
    if (mood !== undefined) normalized.mood = mood
    if (body.cover !== undefined) normalized.cover = validateCover(body.cover)

    if (body.tags !== undefined) {
        // Exceeded max Tags limit
        if (!Array.isArray(body.tags) || body.tags.length > MAX_TAGS) throw new Error(`tags must contain at most ${MAX_TAGS} items`)

        normalized.tags = body.tags.map((tag, index) => cleanString(tag, `tags[${index}]`, { required: true, max: TAG_MAX_LENGTH }))
        const normalizedTags = normalized.tags.map(tag => tag.toLowerCase())

        // Duplicate Tags
        if (new Set(normalizedTags).size !== normalizedTags.length) throw new Error("Duplicate tags are not allowed")
    }

    // Reject request when body has visibility that does not include VISIBILITIES
    if (body.visibility !== undefined) {
        if (!VISIBILITIES.includes(body.visibility)) throw new Error("Invalid visibility")
        normalized.visibility = body.visibility
    }

    // Private with comments on is rejected by commentsAllowedForVisibility in the controller, against the stored visibility too.
    validateBoolean(body.commentsAllowed, "commentsAllowed")

    if (body.commentsAllowed !== undefined) {
        normalized.commentsAllowed = body.commentsAllowed
    }

    if (creating && body.progress !== undefined) {
        validateNumber(body.progress, "progress", PROGRESS_MIN, PROGRESS_MAX)
        normalized.progress = body.progress
    }

    // Send normalized entry body
    return normalized
}

module.exports = { normalizeEntryBody }
