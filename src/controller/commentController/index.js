const { listComments } = require("./listComments")
const { getComment } = require("./getComment")
const { createComment } = require("./createComment")
const { updateComment } = require("./updateComment")
const { hideComment } = require("./hideComment")
const { deleteComment } = require("./deleteComment")
const { listReplies } = require("./listReplies")
const { createReply } = require("./createReply")

module.exports = {
    listComments,
    getComment,
    createComment,
    updateComment,
    hideComment,
    deleteComment,
    listReplies,
    createReply
}
