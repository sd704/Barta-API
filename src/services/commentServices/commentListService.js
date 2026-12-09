const { Comment } = require("../../model/comment")
const { blockedUserIds } = require("../journalReaderContextHelper")
const { AUTHOR_POPULATE } = require("./commentAuthorService")

// One page of top-level comments that this reader may see. Returns { comments, total, countByParent }.
// countByParent maps a comment id to its number of replies. A comment with no replies is not in the map.
// Journal comments have entryId null. Entry comments are pinned to the entry. This stops the two lists from mixing.
const listCommentsPage = async ({ journalId, entryId, viewerId, isAuthor, skip, limit }) => {

    // DB: BlockList lookup for readers only. The author moderates every comment, so the query is skipped.
    const blockedIds = isAuthor ? [] : await blockedUserIds(viewerId)

    // entryId null matches null or missing in Mongo, which is how journal comments are stored.
    const query = { journalId, entryId, parentId: null } // parentId null — top-level comments only. Replies are listed separately.

    if (!isAuthor) {
        query.isHidden = false // Readers never receive hidden comments.
        if (blockedIds.length) {
            query.userId = { $nin: blockedIds } // $nin — exclude comments by anyone in a block with this reader.
        }
    }

    const [comments, total] = await Promise.all([
        Comment.find(query).sort({ createdAt: 1, _id: 1 }).skip(skip).limit(limit).populate(AUTHOR_POPULATE).lean(),
        Comment.countDocuments(query) // DB: countDocuments with the same filter — total comments this reader can see.
    ])

    const commentIds = comments.map(comment => comment._id)
    const replyMatch = { parentId: { $in: commentIds } } // Replies of the comments on this page only.
    if (!isAuthor) {
        replyMatch.isHidden = false // Hidden replies do not increase the count a reader sees.
        if (blockedIds.length) {
            replyMatch.userId = { $nin: blockedIds }
        }
    }

    // Get reply count
    // Output: [{ _id: parentId, count }]. A comment with no replies has no row, so the code defaults it to 0.
    const replyCounts = comments.length
        ? await Comment.aggregate([{ $match: replyMatch }, { $group: { _id: "$parentId", count: { $sum: 1 } } }])
        : [] // Skip the aggregate on an empty page.

    const countByParent = new Map(replyCounts.map(item => [item._id.toString(), item.count]))

    return { comments, total, countByParent }
}

module.exports = { listCommentsPage }
