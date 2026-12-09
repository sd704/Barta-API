const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Comment } = require("../../model/comment")
const { httpError } = require("../../utils/httpErrorHelper")
const { loadReaderContextForJournal } = require("../journalReaderContextHelper")
const { entryInteractionError, fullJournalAccessError } = require("../../policy/journalAccessPolicy")
const { commentsClosedMessage } = require("../../policy/journalRules")

// These checks run inside a write transaction. entryId is undefined for a journal comment.

// Recheck journal and entry inside a DB write transaction
const assertReadableContext = async ({ userId, journalId, entryId }, session) => {
    const journal = await Journal.findById(journalId).session(session)
    if (!journal) throw httpError(404, "Journal does not exist")

    let entry = null
    if (entryId) {
        entry = await Entry.findOne({ _id: entryId, journalId: journal._id }).session(session)
        if (!entry) throw httpError(404, "Entry does not exist")
    }

    // The author can moderate a private journal. entryInteractionError hides private journals from everyone.
    if (!journal.authorId.equals(userId)) {
        const { relationships, followedIds, subscribedAuthorIds } = await loadReaderContextForJournal(userId, journal, session)
        const failure = entry
            ? entryInteractionError(journal, entry, userId, relationships, followedIds, subscribedAuthorIds)
            : fullJournalAccessError(journal, userId, relationships, followedIds, subscribedAuthorIds)

        if (failure) throw httpError(failure.statusCode, failure.message)
    }

    return { journal, entry }
}

// Check journal/entry is private or commentsAllowed=true, Used for create comment and reply comment
const assertWritableContext = async (target, session) => {
    const context = await assertReadableContext(target, session)
    const message = commentsClosedMessage(context.journal, context.entry) // Same check as requireCommentsOpen, on the copies read inside the transaction.
    if (message) throw httpError(403, message)
    return context
}

// Reloads the comment inside the transaction and, for a reply.
// Hide works even after comments are turned off. The text edit checks closedMessage, if the comment is not hidden.
// target is { userId, journalId, entryId, commentId, isAuthor }.
const loadCommentForChange = async (target, session) => {
    const context = await assertReadableContext(target, session)

    const comment = await Comment.findById(target.commentId).session(session)
    if (!comment) throw httpError(404, "Comment does not exist")

    // Only for replies. The parent's isHidden decides whether readers can see this reply at all.
    const parent = comment.parentId
        ? await Comment.findById(comment.parentId).select("isHidden").session(session).lean()
        : null

    return {
        comment,
        closedMessage: commentsClosedMessage(context.journal, context.entry),
        parentHidden: Boolean(parent?.isHidden),
        isAuthor: target.isAuthor,
        isCommenter: comment.userId.equals(target.userId),
        concealed: comment.isHidden || Boolean(parent?.isHidden)
    }
}

module.exports = {
    assertReadableContext,
    assertWritableContext,
    loadCommentForChange
}
