const { getOwnJournals } = require("./getOwnJournals")
const { getUserJournals } = require("./getUserJournals")
const { getJournal } = require("./getJournal")
const { createJournal } = require("./createJournal")
const { updateJournal } = require("./updateJournal")
const { deleteJournal } = require("./deleteJournal")
const { getChapters } = require("./getChapters")
const { deleteChapter } = require("./deleteChapter")

module.exports = {
    getOwnJournals,
    getUserJournals,
    getJournal,
    createJournal,
    updateJournal,
    deleteJournal,
    getChapters,
    deleteChapter
}
