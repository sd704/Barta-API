const { Entry } = require("../../model/entry")
const { canReadEntryWithAccess } = require("../../policy/journalAccessPolicy")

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

// The journal as one reader may see it: chapters in order, each with the entries that reader may open.
// journal is a plain object. access is req.journalAccess (mode, isAuthor, ...).
const buildJournalView = async (journal, access) => {
    const entries = await Entry.find({ journalId: journal._id }).sort({ createdAt: 1 }).lean()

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
                    .filter(entry => entry.visibility !== "private")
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
    buildJournalView
}
