const { Entry } = require("../../model/entry")
const { canReadEntryWithAccess } = require("../../policy/journalAccessPolicy")
const { withReactionFlags } = require("../engagementServices/reactionService")

// Fields a reader without full access does not get. Preview (selected journal) and teaser (subscribed journal) leave them out.
// Used by the single journal and by the user's journal list, so both show the same thing for the same reader.
const LIMITED_VIEW_FIELDS = ["progress", "endedAt", "lastEntryAt", "aiSummary"]

// Sets journal.view to the reader's access mode and, when that is not "full", removes LIMITED_VIEW_FIELDS.
const applyAccessView = (journal, mode) => {
    journal.view = mode // Full, Preview or Teaser

    if (mode !== "full") {
        for (const field of LIMITED_VIEW_FIELDS) {
            delete journal[field]
        }
    }
    return journal
}

// entryCount and milestoneCount without the private entries, so a reader does not learn how many there are.
// journals are plain objects of other people. The stored counts stay the author's.
const applySharedCounts = async (journals) => {
    if (!journals.length) return journals

    const rows = await Entry.aggregate([
        { $match: { journalId: { $in: journals.map(journal => journal._id) }, visibility: { $ne: "private" } } },
        { $group: { _id: "$journalId", entries: { $sum: 1 }, milestones: { $sum: { $cond: [{ $eq: ["$type", "milestone"] }, 1, 0] } } } }
    ])
    const countsById = new Map(rows.map(row => [row._id.toString(), row]))

    for (const journal of journals) {
        const counts = countsById.get(journal._id.toString())
        journal.entryCount = counts?.entries ?? 0
        journal.milestoneCount = counts?.milestones ?? 0
    }
    return journals
}

// The journal as one reader may see it: chapters in order, each with the entries that reader may open.
// journal is a plain object. access is req.journalAccess (mode, isAuthor, ...). With full access each readable entry has isLiked and isSaved.
const buildJournalView = async (journal, access, userId) => {
    const query = { journalId: journal._id }
    if (!access.isAuthor) {
        query.visibility = { $ne: "private" } // Readers get no placeholder and no count for a private entry
    }
    const storedEntries = await Entry.find(query).select("-body").sort({ createdAt: 1 }).lean() // GET "/api/entries/:eid" has the body
    const entries = access.mode === "full" ? await withReactionFlags(storedEntries, userId, access.isAuthor) : storedEntries // A preview or teaser shows no likes

    const entriesByChapter = new Map()

    for (const entry of entries) {
        const key = entry.chapterId.toString()
        if (!entriesByChapter.has(key)) {
            entriesByChapter.set(key, [])
        }
        entriesByChapter.get(key).push(entry)
    }

    applyAccessView(journal, access.mode) // Sets view, and drops the fields a preview or teaser does not get

    if (!access.isAuthor) {
        delete journal.pinned // Only the author's own journal routes include pinned.
        journal.entryCount = entries.length
        journal.milestoneCount = entries.filter(entry => entry.type === "milestone").length
    }

    journal.chapters = journal.chapters
        .sort((a, b) => a.order - b.order)
        .map(chapter => {

            const chapterEntries = entriesByChapter.get(chapter._id.toString()) || [] // Specific Chapter Entries

            if (access.mode === "preview") {
                return { ...chapter, entries: [], hiddenEntryCount: chapterEntries.length } // Every entry is hidden, so the list stays empty.
            }

            if (access.mode === "teaser") {
                const visibleTitles = chapterEntries
                    .slice(0, 3) // Only first 3 entries visible
                    .map(entry => ({ _id: entry._id, title: entry.title, hidden: false }))

                return {
                    ...chapter,
                    entries: visibleTitles,
                    hiddenEntryCount: Math.max(0, chapterEntries.length - visibleTitles.length)
                }
            }

            // For Full access
            return {
                ...chapter,
                entries: chapterEntries.map(entry => canReadEntryWithAccess(entry, access) ? entry : { _id: entry._id, hidden: true })
            }
        })

    return journal
}

module.exports = {
    applyAccessView,
    applySharedCounts,
    buildJournalView
}
