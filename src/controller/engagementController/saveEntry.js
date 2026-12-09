const { Bookmark } = require("../../model/bookmark")
const { incrementBookmarkCount } = require("../../services/bookmarkCounterHelper")
const { addReaction } = require("./reactionHelpers")

// For POST '/save'
const saveEntry = (req, res) => addReaction(req, res, {
    Model: Bookmark,
    increment: incrementBookmarkCount,
    countField: "bookmarkCount",
    createdMessage: title => `You saved '${title}'`,
    duplicateMessage: title => `You have already saved '${title}'`
})

module.exports = { saveEntry }
