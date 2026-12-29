const { Journal } = require("../../model/journal")
const { Entry } = require("../../model/entry")
const { Follow } = require("../../model/follow")
const { Bookmark } = require("../../model/bookmark")
const { loadRelationships, loadSubscribedAuthorIds } = require("../journalReaderContextHelper")
const { canReadJournal, canReadEntry } = require("../../policy/journalAccessPolicy")
const { AUTHOR_CARD_FIELDS } = require("../../utils/constant")
const { applySharedCounts } = require("../journalServices/journalViewService")

// Loads every active follow and hides journals the reader can no longer open. The caller slices the page in memory.
// status is the optional journal status filter: active, paused, completed, or archived.
// Returns { followCount, visibleJournals, hiddenCount }. followCount is all follows, before any filter.
const loadFollowedJournals = async (userId, status) => {
    const follows = await Follow.find({ followerId: userId, status: "active" }).sort({ createdAt: -1 }).lean() // most recently followed first
    const journalIds = follows.map(follow => follow.journalId)

    const journals = await Journal.find({ _id: { $in: journalIds } })
        .select("-chapters -pinned").populate({ path: "author", select: AUTHOR_CARD_FIELDS }).lean()
    const journalById = new Map(journals.map(journal => [journal._id.toString(), journal])) // Follow order is preserved by looking up each follow.

    const authorIds = journals.map(journal => journal.authorId)
    const relationships = await loadRelationships(userId, authorIds)
    const followedIds = new Set(follows.map(follow => follow.journalId.toString())) // Selected journals are readable because these follows are active.
    const subscribedAuthorIds = await loadSubscribedAuthorIds(userId, authorIds)

    const visibleJournals = follows.reduce((journals, follow) => {
        const journal = journalById.get(follow.journalId.toString())

        if (!journal || !canReadJournal(journal, userId, relationships, followedIds, subscribedAuthorIds)) {
            return journals // Deleted journal, or visibility changed to private/friends/unsubscribed.
        }

        if (status && journal.status !== status) return journals

        journals.push({ ...journal, author: journal.author || null, followedAt: follow.createdAt })
        return journals
    }, [])

    await applySharedCounts(visibleJournals)

    // Status mismatches are not hidden journals. Count only follows whose journal matches the filter.
    const inFilter = status
        ? follows.filter(follow => journalById.get(follow.journalId.toString())?.status === status)
        : follows
    const hiddenCount = inFilter.length - visibleJournals.length

    return { followCount: follows.length, visibleJournals, hiddenCount }
}

// Loads every bookmark and hides entries the reader can no longer open. The caller slices the page in memory.
// type is the optional entry type filter: journal, decision, milestone, failure, lesson, or launch.
// Returns { bookmarkCount, visible, hiddenCount }. bookmarkCount is all bookmarks, before any filter.
const loadSavedEntries = async (userId, type) => {
    const bookmarks = await Bookmark.find({ userId }).sort({ createdAt: -1 }).lean() // most recently saved first
    const bookmarkIds = bookmarks.map(bookmark => bookmark.entryId)

    const entries = await Entry.find({ _id: { $in: bookmarkIds } }).select("-body").lean() // remove body
    const entryById = new Map(entries.map(entry => [entry._id.toString(), entry]))
    const journalIds = [...new Set(entries.map(entry => entry.journalId.toString()))]

    const journals = await Journal.find({ _id: { $in: journalIds } })
        .select("title category cover visibility authorId").populate({ path: "author", select: AUTHOR_CARD_FIELDS }).lean()
    const journalById = new Map(journals.map(journal => [journal._id.toString(), journal]))

    const authorIds = journals.map(journal => journal.authorId)
    const [relationships, follows, subscribedAuthorIds] = await Promise.all([
        loadRelationships(userId, authorIds),
        Follow.find({ followerId: userId, journalId: { $in: journals.map(journal => journal._id) }, status: "active" }).select("journalId").lean(),
        loadSubscribedAuthorIds(userId, authorIds)
    ])

    const followedIds = new Set(follows.map(follow => follow.journalId.toString()))

    const visible = bookmarks.reduce((arr, bookmark) => {
        const entry = entryById.get(bookmark.entryId.toString())
        const journal = entry && journalById.get(entry.journalId.toString())

        if (!entry || !journal || !canReadEntry(entry, journal, userId, relationships, followedIds, subscribedAuthorIds)) {
            return arr // Entry or journal deleted, or the reader lost access.
        }

        if (type && entry.type !== type) return arr

        arr.push({
            ...entry,
            journal: { // Small parent card, not the whole journal.
                _id: journal._id,
                title: journal.title,
                category: journal.category,
                cover: journal.cover,
                visibility: journal.visibility,
                author: journal.author || null
            },
            savedAt: bookmark.createdAt
        })
        return arr
    }, [])

    // Type mismatches are not hidden entries. Count only bookmarks whose entry matches the filter.
    const inFilter = type
        ? bookmarks.filter(bookmark => entryById.get(bookmark.entryId.toString())?.type === type)
        : bookmarks
    const hiddenCount = inFilter.length - visible.length

    return { bookmarkCount: bookmarks.length, visible, hiddenCount }
}

module.exports = {
    loadFollowedJournals,
    loadSavedEntries
}
