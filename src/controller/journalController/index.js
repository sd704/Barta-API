const { getOwnJournals } = require("./getOwnJournals")
const { getJournalCounts } = require("./getJournalCounts")
const { getUserJournals } = require("./getUserJournals")
const { getJournal } = require("./getJournal")
const { createJournal } = require("./createJournal")
const { updateJournal } = require("./updateJournal")
const { deleteJournal } = require("./deleteJournal")
const { getChapters } = require("./getChapters")
const { deleteChapter } = require("./deleteChapter")

module.exports = {
    getOwnJournals,
    getJournalCounts,
    getUserJournals,
    getJournal,
    createJournal,
    updateJournal,
    deleteJournal,
    getChapters,
    deleteChapter
}
