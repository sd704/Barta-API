const { Journal } = require("../../model/journal")
const { Follow } = require("../../model/follow")
const { Connection } = require("../../model/connection")
const { BlockList } = require("../../model/blocklist")
const { Subscription } = require("../../model/subscription")
const { resolveAccessMode } = require("../../policy/journalAccessPolicy")
const { participantKey } = require("../../utils/participantKeyHelper")
const { journalTextFilter } = require("./journalSortService")
const { readKeysetPage } = require("../../utils/keysetHelper")
const { applyAccessView, applySharedCounts } = require("./journalViewService")

// How the reader and the author are related: blocked, friends (accepted connection), or the reader pays the author.
const findReaderRelation = async (userId, authorId) => {
    const participants = participantKey(userId, authorId)

    // Check Connection with user
    const [blocked, connection, subscribed] = await Promise.all([
        BlockList.exists({ participants }),
        Connection.exists({ participants, status: "accepted" }),
        Subscription.exists({ subscriberId: userId, authorId })
    ])

    return { blocked, connection, subscribed }
}

// Lists every journal of that user except private ones, so a selected or subscribed journal can be found and requested.
// Each item is as much as the reader may open: "full", "preview" (selected, not approved) or "teaser" (subscribed, not paid).
// A friends-only journal is only in the list for a friend. It is left out of the query, so a non-friend cannot see it in the list or in the total.
// spec and cursor: the sort and the decoded ?before=. total is only counted for the first page.
const listJournalsForReader = async ({ userId, authorId, relation, status, search, spec, cursor, limit }) => {
    const { connection, subscribed } = relation

    const visibilities = ["public", "selected", "subscribed"]
    if (connection) {
        visibilities.push("friends")
    }

    const filter = {
        authorId,
        visibility: { $in: visibilities },
        ...(status && { status }),
        ...(search && journalTextFilter(search))
    }

    const [{ data: journals, nextCursor }, total] = await Promise.all([
        readKeysetPage({ model: Journal, filter, spec, cursor, limit, select: "-chapters -pinned" }), // Exclude Chapters
        cursor ? undefined : Journal.countDocuments(filter)
    ])

    // Only the selected journals on this page need the follow check. An active follow is an approved one.
    const selectedIds = journals.filter(journal => journal.visibility === "selected").map(journal => journal._id)
    const follows = selectedIds.length
        ? await Follow.find({ followerId: userId, status: "active", journalId: { $in: selectedIds } }).select("journalId").lean()
        : []
    const followedIds = new Set(follows.map(follow => follow.journalId.toString()))

    await applySharedCounts(journals)

    const data = journals.map(journal => {
        const mode = resolveAccessMode(journal, {
            isFriend: Boolean(connection),
            isFollower: followedIds.has(journal._id.toString()),
            isSubscriber: Boolean(subscribed)
        })
        return applyAccessView(journal, mode)
    })

    return { data, nextCursor, total }
}

module.exports = {
    findReaderRelation,
    listJournalsForReader
}
