const { Journal } = require("../model/journal")
const { Entry } = require("../model/entry")
const { Like } = require("../model/like")
const { Bookmark } = require("../model/bookmark")
const { httpError } = require("../utils/httpError")
const { runInTransaction } = require("../utils/transaction")
const { loadReaderContextForJournal } = require("../services/journalReaderContext")
const { entryInteractionError } = require("../policy/journalAccessPolicy")
const { incrementLikeCount, decrementLikeCount } = require("../services/likeCounter")
const { incrementBookmarkCount, decrementBookmarkCount } = require("../services/bookmarkCounter")
const { addLikeNotification } = require("../services/notificationWriteService")
const { removeLikeNotification } = require("../services/notificationRetractService")
const { runNotification } = require("../services/notificationHelpers")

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

// Insert a Like or Bookmark
const addReaction = async (req, res, options) => {
    const userId = req.userObj._id
    const entryId = req.entry._id

    try {
        await runInTransaction(async session => {
            await assertEntryInteraction(userId, req.journal._id, entryId, session)
            await options.Model.create([{ userId, entryId }], { session }) // Model: Like/Bookmark passed as parameter
            await options.increment(entryId, session)
        })
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: options.duplicateMessage(req.entry.title) })
        throw error
    }

    const updated = await Entry.findById(entryId).select(options.countField).lean() // null if the entry was deleted right after the commit.

    // Send notification after commit
    if (updated && options.afterCommit) {
        options.afterCommit(req, updated[options.countField]) // (req, count) => runNotification(() => addLikeNotification({}))
    }

    res.status(201).json({
        message: options.createdMessage(req.entry.title),
        data: {
            entryId,
            [options.countField]: updated?.[options.countField] ?? 0
        }
    })
}

// Delete a Like or Bookmark
const removeReaction = async (req, res, options) => {
    const userId = req.userObj._id
    const entryId = req.entry._id

    const title = await runInTransaction(async session => {
        const entry = await assertEntryInteraction(userId, req.journal._id, entryId, session)

        const deleted = await options.Model.findOneAndDelete({ userId, entryId }, { session }) // Model: Like/Bookmark passed as parameter

        if (!deleted) throw httpError(404, options.missingMessage(entry.title))

        await options.decrement(entryId, session)
        return entry.title
    })

    const updated = await Entry.findById(entryId).select(options.countField).lean() // null if the entry was deleted right after the commit.

    // Send notification after commit
    if (updated && options.afterCommit) {
        options.afterCommit(req, updated[options.countField]) // (req, count) => runNotification(() => addLikeNotification({}))
    }

    res.status(200).json({
        message: options.removedMessage(title),
        data: {
            entryId,
            [options.countField]: updated?.[options.countField] ?? 0
        }
    })
}

// For POST '/like'
const likeEntry = (req, res) => addReaction(req, res, {
    Model: Like,
    increment: incrementLikeCount,
    countField: "likeCount",
    afterCommit: (req, likeCount) => runNotification(() => addLikeNotification({
        recipientId: req.entry.authorId,
        actorId: req.userObj._id,
        journalId: req.journal._id,
        entryId: req.entry._id,
        actorCount: likeCount
    })),
    createdMessage: title => `You liked '${title}'`,
    duplicateMessage: title => `You have already liked '${title}'`
})

// For DELETE '/like'
const unlikeEntry = (req, res) => removeReaction(req, res, {
    Model: Like,
    decrement: decrementLikeCount,
    countField: "likeCount",
    afterCommit: (req, likeCount) => runNotification(() => removeLikeNotification({
        recipientId: req.entry.authorId,
        actorId: req.userObj._id,
        entryId: req.entry._id,
        actorCount: likeCount
    })),
    removedMessage: title => `You removed your like from '${title}'`,
    missingMessage: title => `You have not liked '${title}'`
})

// For POST '/save'
const saveEntry = (req, res) => addReaction(req, res, {
    Model: Bookmark,
    increment: incrementBookmarkCount,
    countField: "bookmarkCount",
    createdMessage: title => `You saved '${title}'`,
    duplicateMessage: title => `You have already saved '${title}'`
})

// For DELETE '/save'
const unsaveEntry = (req, res) => removeReaction(req, res, {
    Model: Bookmark,
    decrement: decrementBookmarkCount,
    countField: "bookmarkCount",
    removedMessage: title => `You removed '${title}' from your saved entries`,
    missingMessage: title => `You have not saved '${title}'`
})

module.exports = {
    likeEntry,
    unlikeEntry,
    saveEntry,
    unsaveEntry
}