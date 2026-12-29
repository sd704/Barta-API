const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Like } = require("../../model/like")
const { Bookmark } = require("../../model/bookmark")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { loadReaderContextForJournal } = require("../journalReaderContextHelper")
const { entryInteractionError } = require("../../policy/journalAccessPolicy")

// Shared authorization for like and save, both adding and removing.
const assertEntryInteraction = async (userId, journalId, entryId, session) => {
    const journal = await Journal.findById(journalId).session(session)
    const entry = await Entry.findOne({ _id: entryId, journalId }).session(session)

    if (!journal) throw httpError(404, "Journal does not exist")
    if (!entry) throw httpError(404, "Entry does not exist")

    if (journal.authorId.equals(userId) || entry.authorId.equals(userId)) {
        throw httpError(403, "You cannot like or save your own entry")
    }

    const { relationships, followedIds, subscribedAuthorIds } = await loadReaderContextForJournal(userId, journal, session)
    const failure = entryInteractionError(
        journal,
        entry,
        userId,
        relationships,
        followedIds,
        subscribedAuthorIds
    )

    if (failure) throw httpError(failure.statusCode, failure.message)
    return entry
}

// Insert a Like or Bookmark. Model is Like or Bookmark. increment raises the matching counter on the entry.
// A second one fails with Mongo error 11000 (duplicate key). The caller decides what to answer.
const insertReaction = async ({ userId, journalId, entryId, Model, increment }) => {
    await runInTransaction(async session => {
        await assertEntryInteraction(userId, journalId, entryId, session)
        await Model.create([{ userId, entryId }], { session })
        await increment(entryId, session)
    })
}

// Delete a Like or Bookmark. Returns the entry title. missingMessage(title) is the 404 message when there was nothing to delete.
const deleteReaction = async ({ userId, journalId, entryId, Model, decrement, missingMessage }) => {
    return runInTransaction(async session => {
        const entry = await assertEntryInteraction(userId, journalId, entryId, session)

        const deleted = await Model.findOneAndDelete({ userId, entryId }, { session })

        if (!deleted) throw httpError(404, missingMessage(entry.title))

        await decrement(entryId, session)
        return entry.title
    })
}

// The entry's counter after the change. Null if the entry was deleted right after the commit.
const readReactionCount = (entryId, countField) => Entry.findById(entryId).select(countField).lean()

// The entries with isLiked and isSaved for this reader. entries are plain objects.
// The author cannot like or save their own entries, so both are false without a lookup.
const withReactionFlags = async (entries, userId, isAuthor) => {
    let likedIds = new Set()
    let savedIds = new Set()

    if (!isAuthor && entries.length) {
        const query = { userId, entryId: { $in: entries.map(entry => entry._id) } }
        const [likes, bookmarks] = await Promise.all([
            Like.find(query).select("entryId").lean(),
            Bookmark.find(query).select("entryId").lean()
        ])
        likedIds = new Set(likes.map(like => like.entryId.toString()))
        savedIds = new Set(bookmarks.map(bookmark => bookmark.entryId.toString()))
    }

    return entries.map(entry => ({
        ...entry,
        isLiked: likedIds.has(entry._id.toString()),
        isSaved: savedIds.has(entry._id.toString())
    }))
}

module.exports = {
    withReactionFlags,
    insertReaction,
    deleteReaction,
    readReactionCount
}
