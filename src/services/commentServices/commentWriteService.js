const { Comment } = require("../../model/comment")
const { BlockList } = require("../../model/blocklist")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { participantKey } = require("../../utils/participantKeyHelper")
const { incrementCommentCount } = require("../commentCounterHelper")
const { assertWritableContext } = require("./commentContextService")

// Adds a top-level journal or entry comment. parentId is always null. Replies use addReply.
// entryId is undefined for a journal comment. Returns the created comment.
const addComment = async ({ userId, journalId, entryId, text }) => {
    return runInTransaction(async session => {
        const { entry } = await assertWritableContext({ userId, journalId, entryId }, session)

        const [comment] = await Comment.create([{
            journalId,
            entryId: entry ? entry._id : null,
            parentId: null,
            userId,
            text
        }], { session })

        // An entry comment increments the entry. A journal comment increments the journal.
        await incrementCommentCount({ journalId, entryId: entry ? entry._id : null }, session)
        return comment
    })
}

// Adds a reply. The parent must be top-level. Returns the created reply.
const addReply = async ({ userId, journalId, entryId, parentId, isAuthor, text }) => {
    return runInTransaction(async session => {
        await assertWritableContext({ userId, journalId, entryId }, session)

        const parent = await Comment.findById(parentId).session(session)
        if (!parent) throw httpError(404, "Comment does not exist")
        if (parent.parentId) throw httpError(400, "Replies can only be added to the original comment") // Depth stays at two.
        if (parent.isHidden) throw httpError(404, "Comment does not exist") // No new replies while the parent is hidden. The author sees the same 404.

        if (!isAuthor) {
            const blocked = await BlockList.exists({ participants: participantKey(userId, parent.userId) }).session(session)
            if (blocked) throw httpError(404, "Comment does not exist")
        }

        const [comment] = await Comment.create([{
            journalId: parent.journalId,
            entryId: parent.entryId,
            parentId: parent._id,
            userId,
            text
        }], { session })

        // A reply follows its parent: an entry reply increments the entry, a journal reply increments the journal.
        await incrementCommentCount({ journalId: parent.journalId, entryId: parent.entryId }, session)
        return comment
    })
}

module.exports = {
    addComment,
    addReply
}
