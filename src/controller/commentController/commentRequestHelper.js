// What the comment services need to know about a request: who is asking, and which journal, entry and comment it is about.
// entryId is undefined for a journal comment. commentId is undefined when the request has no comment yet.
const commentRequest = (req) => ({
    userId: req.userObj._id,
    journalId: req.journal._id,
    entryId: req.entry ? req.entry._id : undefined,
    commentId: req.comment ? req.comment._id : undefined,
    isAuthor: req.journalAccess.isAuthor
})

module.exports = { commentRequest }
