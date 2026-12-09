const { Bookmark } = require("../../model/bookmark")
const { decrementBookmarkCount } = require("../../services/bookmarkCounterHelper")
const { removeReaction } = require("./reactionHelpers")

// For DELETE '/save'
const unsaveEntry = (req, res) => removeReaction(req, res, {
    Model: Bookmark,
    decrement: decrementBookmarkCount,
    countField: "bookmarkCount",
    removedMessage: title => `You removed '${title}' from your saved entries`,
    missingMessage: title => `You have not saved '${title}'`
})

module.exports = { unsaveEntry }
