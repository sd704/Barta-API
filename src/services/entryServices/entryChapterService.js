const { httpError } = require("../../utils/httpErrorHelper")

// The chapter id, if the chapter belongs to this journal
const findChapterId = (journal, chapterId) => {
    const chapter = journal.chapters.id(chapterId)
    if (!chapter) throw httpError(400, "Selected chapter does not belong to this journal")
    return chapter._id
}

// Adds a chapter at the end and returns its id. The journal is saved by the caller.
const addChapter = (journal, title) => {
    const nextOrder = journal.chapters.length ? Math.max(...journal.chapters.map(item => item.order)) + 1 : 1
    journal.chapters.push({ title, order: nextOrder })
    return journal.chapters[journal.chapters.length - 1]._id
}

module.exports = {
    findChapterId,
    addChapter
}
