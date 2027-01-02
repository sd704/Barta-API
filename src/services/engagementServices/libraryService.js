const mongoose = require("mongoose")
const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Follow } = require("../../model/follow")
const { Bookmark } = require("../../model/bookmark")
const { loadRelationships, loadSubscribedAuthorIds } = require("../journalReaderContextHelper")
const { canReadJournal, readableEntryVisibilities } = require("../../policy/journalAccessPolicy")
const { participantKey } = require("../../utils/participantKeyHelper")
const { toPage, pageStages, readKeysetPage } = require("../../utils/keysetHelper")
const { containsText } = require("../../utils/textSearchHelper")
const { AUTHOR_CARD_FIELDS, FOLDER_PREVIEW_COUNT } = require("../../utils/constant")
const { applySharedCounts } = require("../journalServices/journalViewService")
const { journalTextFilter } = require("../journalServices/journalSortService")
const { bookmarkSort } = require("./librarySortService")

// Both lists first work out what the reader may still open, from ids and a few small fields.
// The journals and entries themselves are then read one page at a time.

// Which of the followed journals the reader can still open
const loadFollowedContext = async (userId) => {
    const follows = await Follow.find({ followerId: userId, status: "active" }).select("journalId createdAt").lean()
    const journals = await Journal.find({ _id: { $in: follows.map(follow => follow.journalId) } }).select("authorId visibility status").lean()

    const authorIds = journals.map(journal => journal.authorId)
    const relationships = await loadRelationships(userId, authorIds)
    const followedIds = new Set(follows.map(follow => follow.journalId.toString())) // Selected journals are readable because these follows are active.
    const subscribedAuthorIds = await loadSubscribedAuthorIds(userId, authorIds)

    // Deleted journals are already missing. The others drop out when they became private, friends only or subscribed.
    const readable = journals.filter(journal => canReadJournal(journal, userId, relationships, followedIds, subscribedAuthorIds))

    return { follows, journals, readable }
}

// status and search are optional. spec and cursor are the sort and the decoded ?before=.
// Returns { data, nextCursor, followCount, readableCount, hiddenCount, total }.
// The counts are for the status filter. total also counts the search, and is only there for the first page.
const listFollowedJournals = async ({ userId, status, search, spec, cursor, limit }) => {
    const { follows, journals, readable } = await loadFollowedContext(userId)

    const ofStatus = (list) => status ? list.filter(journal => journal.status === status) : list
    const readableCount = ofStatus(readable).length
    // Status mismatches are not hidden journals. A deleted journal has no status, so it only counts without a filter.
    const hiddenCount = (status ? ofStatus(journals).length : follows.length) - readableCount

    const filter = {
        _id: { $in: readable.map(journal => journal._id) },
        ...(status && { status }),
        ...(search && journalTextFilter(search))
    }

    const query = Journal.aggregate([
        { $match: filter },
        { $addFields: { activeAt: { $ifNull: ["$lastEntryAt", "$updatedAt"] } } },
        ...pageStages(spec, cursor, limit),
        { $project: { chapters: 0, pinned: 0 } }
    ])
    if (spec.collation) query.collation(spec.collation)
    const { data: rows, nextCursor } = toPage(await query, spec, limit)

    await Journal.populate(rows, { path: "author", select: AUTHOR_CARD_FIELDS })
    const followedAt = new Map(follows.map(follow => [follow.journalId.toString(), follow.createdAt]))
    const data = rows.map(({ activeAt, ...journal }) => ({
        ...journal,
        author: journal.author || null,
        followedAt: followedAt.get(journal._id.toString())
    }))
    await applySharedCounts(data)

    let total
    if (!cursor) total = search ? await Journal.countDocuments(filter) : readableCount

    return { data, nextCursor, followCount: follows.length, readableCount, hiddenCount, total }
}

// Which of the saved entries the reader can still open, as a query condition
const loadBookmarkContext = async (userId) => {
    const bookmarks = await Bookmark.find({ userId }).select("entryId createdAt").lean()
    const entryIds = bookmarks.map(bookmark => bookmark.entryId)
    const journalIds = await Entry.distinct("journalId", { _id: { $in: entryIds } })
    const journals = await Journal.find({ _id: { $in: journalIds } }).select("title category cover visibility authorId").lean()

    const authorIds = journals.map(journal => journal.authorId)
    const [relationships, follows, subscribedAuthorIds] = await Promise.all([
        loadRelationships(userId, authorIds),
        Follow.find({ followerId: userId, journalId: { $in: journalIds }, status: "active" }).select("journalId").lean(),
        loadSubscribedAuthorIds(userId, authorIds)
    ])
    const followedIds = new Set(follows.map(follow => follow.journalId.toString()))

    // Journals whose entries of one visibility the reader may open
    const byVisibility = new Map()
    const ownIds = []

    for (const journal of journals) {
        if (!canReadJournal(journal, userId, relationships, followedIds, subscribedAuthorIds)) continue

        const visibilities = readableEntryVisibilities({
            isAuthor: journal.authorId.equals(userId),
            isFriend: relationships.friends.has(participantKey(userId, journal.authorId)),
            isFollower: followedIds.has(journal._id.toString()),
            isSubscriber: subscribedAuthorIds.has(journal.authorId.toString())
        })

        if (!visibilities) ownIds.push(journal._id) // Your own journal
        else for (const visibility of visibilities) {
            if (!byVisibility.has(visibility)) byVisibility.set(visibility, [])
            byVisibility.get(visibility).push(journal._id)
        }
    }

    const branches = [...byVisibility].map(([visibility, ids]) => ({ visibility, journalId: { $in: ids } }))
    if (ownIds.length) branches.push({ journalId: { $in: ownIds } })

    const visible = branches.length ? { _id: { $in: entryIds }, $or: branches } : { _id: { $in: [] } }

    return { bookmarks, entryIds, journals, visible }
}

// Entry cards: the entry without its body, a small parent card with the author, and when it was saved
const toSavedItems = async (entries, { bookmarks, journals }) => {
    const journalById = new Map(journals.map(journal => [journal._id.toString(), journal]))
    const parents = [...new Set(entries.map(entry => entry.journalId.toString()))].map(id => journalById.get(id))
    await Journal.populate(parents.filter(journal => journal.author === undefined), { path: "author", select: AUTHOR_CARD_FIELDS })
    const savedAt = new Map(bookmarks.map(bookmark => [bookmark.entryId.toString(), bookmark.createdAt]))

    return entries.map(entry => ({
        ...entry,
        journal: journalCard(journalById.get(entry.journalId.toString())), // Small parent card, not the whole journal.
        savedAt: savedAt.get(entry._id.toString())
    }))
}

const journalCard = (journal) => ({
    _id: journal._id,
    title: journal.title,
    category: journal.category,
    cover: journal.cover,
    visibility: journal.visibility,
    author: journal.author || null
})

// The search matches the journal title and the entry's title, preview and tags
const bookmarkSearch = (text, journals) => {
    const pattern = containsText(text)
    const titled = journals.filter(journal => pattern.test(journal.title)).map(journal => journal._id)
    return { $or: [{ title: pattern }, { preview: pattern }, { tags: pattern }, { journalId: { $in: titled } }] }
}

// The filters of one request. type, search and journalId are optional.
const readBookmarkFilter = async (userId, { type, search, journalId }) => {
    const context = await loadBookmarkContext(userId)

    // Which saves the request is about, before access is looked at
    const scope = {
        ...(type && { type }),
        ...(journalId && { journalId: new mongoose.Types.ObjectId(journalId) })
    }
    const readable = { $and: [context.visible, scope] }
    const filter = search ? { $and: [context.visible, scope, bookmarkSearch(search, context.journals)] } : readable

    return { context, scope, readable, filter }
}

// Counted for the first page only. Type mismatches are not hidden entries.
const countBookmarks = async ({ context, scope, readable }) => {
    const readableCount = await Entry.countDocuments(readable)
    const inScope = Object.keys(scope).length
        ? await Entry.countDocuments({ _id: { $in: context.entryIds }, ...scope })
        : context.bookmarks.length // Also counts saves whose entry is gone

    return { bookmarkCount: context.bookmarks.length, readableCount, hiddenCount: inScope - readableCount }
}

// Returns { data, nextCursor } and, for the first page, { bookmarkCount, readableCount, hiddenCount, total }
const listSavedEntries = async ({ userId, spec, cursor, limit, ...filters }) => {
    const request = await readBookmarkFilter(userId, filters)
    const { context, filter } = request

    const { data: entries, nextCursor } = await readKeysetPage({ model: Entry, filter, spec, cursor, limit, select: "-body" })
    const data = await toSavedItems(entries, context)
    if (cursor) return { data, nextCursor }

    const counts = await countBookmarks(request)
    const total = filters.search ? await Entry.countDocuments(filter) : counts.readableCount

    return { data, nextCursor, ...counts, total }
}

// The same saves grouped by journal. The cursor pages the folders, each folder has its newest saves and,
// when it holds more, a nextCursor for GET "/api/library/bookmarks?journalId=".
// total counts the saves, folderCount the folders.
const listBookmarkFolders = async ({ userId, spec, cursor, limit, ...filters }) => {
    const request = await readBookmarkFilter(userId, filters)
    const { context, filter } = request

    const rows = await Entry.aggregate([{ $match: filter }, { $group: { _id: "$journalId", count: { $sum: 1 } } }])
    const countById = new Map(rows.map(row => [row._id.toString(), row.count]))

    const { data: journals, nextCursor } = await readKeysetPage({
        model: Journal, filter: { _id: { $in: rows.map(row => row._id) } }, spec, cursor, limit, select: "title category cover visibility authorId"
    })
    await Journal.populate(journals, { path: "author", select: AUTHOR_CARD_FIELDS })

    const newest = bookmarkSort("newest")
    const data = await Promise.all(journals.map(async (journal) => {
        const page = await readKeysetPage({
            model: Entry, filter: { $and: [filter, { journalId: journal._id }] }, spec: newest, cursor: null, limit: FOLDER_PREVIEW_COUNT, select: "-body"
        })
        const card = journalCard(journal)

        return {
            journal: card,
            count: countById.get(journal._id.toString()),
            entries: await toSavedItems(page.data, { bookmarks: context.bookmarks, journals: [journal] }),
            nextCursor: page.nextCursor
        }
    }))
    if (cursor) return { data, nextCursor }

    const counts = await countBookmarks(request)
    const total = rows.reduce((sum, row) => sum + row.count, 0)

    return { data, nextCursor, ...counts, total, folderCount: rows.length }
}

// The totals shown above the Library, without any filter
const countLibrary = async (userId) => {
    const [{ readable }, { visible }] = await Promise.all([loadFollowedContext(userId), loadBookmarkContext(userId)])
    return { journals: readable.length, bookmarks: await Entry.countDocuments(visible) }
}

module.exports = {
    listFollowedJournals,
    listSavedEntries,
    listBookmarkFolders,
    countLibrary
}
