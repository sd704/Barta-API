const { insertReaction, deleteReaction, readReactionCount } = require("../../services/engagementServices/reactionService")

// Used by like, unlike, save and unsave. options says which Model and counter to use, and which messages to send.

// Insert a Like or Bookmark
const addReaction = async (req, res, options) => {
    const userId = req.userObj._id
    const entryId = req.entry._id

    try {
        await insertReaction({
            userId,
            journalId: req.journal._id,
            entryId,
            Model: options.Model, // Like/Bookmark passed as parameter
            increment: options.increment
        })
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: options.duplicateMessage(req.entry.title) })
        throw error
    }

    const updated = await readReactionCount(entryId, options.countField) // null if the entry was deleted right after the commit.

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

    const title = await deleteReaction({
        userId,
        journalId: req.journal._id,
        entryId,
        Model: options.Model, // Like/Bookmark passed as parameter
        decrement: options.decrement,
        missingMessage: options.missingMessage
    })

    const updated = await readReactionCount(entryId, options.countField) // null if the entry was deleted right after the commit.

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

module.exports = {
    addReaction,
    removeReaction
}
