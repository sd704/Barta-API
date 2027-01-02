const { Comment } = require("../../model/comment")
const { blockedUserIds } = require("../journalReaderContextHelper")
const { keyset, readKeysetPage } = require("../../utils/keysetHelper")
const { AUTHOR_POPULATE } = require("./commentAuthorService")

// Comments and replies read oldest first
const OLDEST_FIRST = [["createdAt", 1, "date"], ["_id", 1, "id"]]
const commentSort = keyset("comments", OLDEST_FIRST)
const replySort = keyset("replies", OLDEST_FIRST)

// What this reader may see. The author moderates every comment, so sees all of them.
const readerFilter = async (viewerId, isAuthor) => {
    if (isAuthor) return {}

    const blockedIds = await blockedUserIds(viewerId) // DB: BlockList lookup for readers only.
    return {
        isHidden: false, // Readers never receive hidden comments.
        ...(blockedIds.length && { userId: { $nin: blockedIds } }) // $nin — exclude comments by anyone in a block with this reader.
    }
}

// One page of top-level comments that this reader may see. Returns { comments, nextCursor, countByParent }
// and, for the first page, total (comments) and totalReplies (the replies under all of them).
// countByParent maps a comment id to its number of replies. A comment with no replies is not in the map.
// Journal comments have entryId null. Entry comments are pinned to the entry. This stops the two lists from mixing.
const listCommentsPage = async ({ journalId, entryId, viewerId, isAuthor, spec, cursor, limit }) => {
    const visible = await readerFilter(viewerId, isAuthor)

    // entryId null matches null or missing in Mongo, which is how journal comments are stored.
    const query = { journalId, entryId, parentId: null, ...visible } // parentId null — top-level comments only. Replies are listed separately.

    const { data: comments, nextCursor } = await readKeysetPage({ model: Comment, filter: query, spec, cursor, limit, populate: AUTHOR_POPULATE })

    // Hidden replies do not increase the count a reader sees.
    const replyMatch = (parentIds) => ({ journalId, entryId, parentId: { $in: parentIds }, ...visible })

    // Get reply count
    // Output: [{ _id: parentId, count }]. A comment with no replies has no row, so the code defaults it to 0.
    const replyCounts = comments.length
        ? await Comment.aggregate([
            { $match: replyMatch(comments.map(comment => comment._id)) }, // Replies of the comments on this page only.
            { $group: { _id: "$parentId", count: { $sum: 1 } } }
        ])
        : [] // Skip the aggregate on an empty page.

    const countByParent = new Map(replyCounts.map(item => [item._id.toString(), item.count]))
    if (cursor) return { comments, nextCursor, countByParent }

    const parentIds = await Comment.find(query).distinct("_id") // All comments this reader can see, not only this page
    const totalReplies = parentIds.length ? await Comment.countDocuments(replyMatch(parentIds)) : 0

    return { comments, nextCursor, countByParent, total: parentIds.length, totalReplies }
}

// One page of the replies under one comment. Returns { replies, nextCursor } and, for the first page, total.
const listRepliesPage = async ({ comment, viewerId, isAuthor, spec, cursor, limit }) => {
    const { journalId, entryId, _id } = comment
    const query = { journalId, entryId, parentId: _id, ...await readerFilter(viewerId, isAuthor) }

    const [{ data: replies, nextCursor }, total] = await Promise.all([
        readKeysetPage({ model: Comment, filter: query, spec, cursor, limit, populate: AUTHOR_POPULATE }),
        cursor ? undefined : Comment.countDocuments(query)
    ])

    return { replies, nextCursor, total }
}

module.exports = { listCommentsPage, listRepliesPage, commentSort, replySort }
