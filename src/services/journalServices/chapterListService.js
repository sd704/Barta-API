const { httpError } = require("../../utils/httpErrorHelper")

// Rebuilds journal.chapters from the full list the client sent. Order is the position in the list.
// An item with cid keeps that chapter (and its entries), an item without cid becomes a new chapter.
// Throws if the list does not match the stored chapters, which aborts the transaction.
const applyChapterList = (journal, chapterList) => {
    const existing = new Map(journal.chapters.map(chapter => [chapter._id.toString(), chapter]))

    for (const { cid } of chapterList) {
        if (cid && !existing.has(cid)) throw httpError(400, `Chapter does not belong to this journal: ${cid}`)
    }

    // Duplicates were rejected by validation, so equal counts means every existing chapter was sent.
    // A smaller count means a chapter is missing, e.g. another tab added one. Chapters are never deleted from this list.
    if (chapterList.filter(item => item.cid).length !== existing.size) {
        throw httpError(409, "chapters must include every existing chapter exactly once")
    }

    journal.chapters = chapterList.map((item, index) => {
        if (!item.cid) return { title: item.title, order: index + 1 } // New chapter

        const chapter = existing.get(item.cid)
        chapter.title = item.title
        chapter.order = index + 1
        return chapter
    })
}

module.exports = {
    applyChapterList
}
