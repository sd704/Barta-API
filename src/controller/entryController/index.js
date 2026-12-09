const { getEntries } = require("./getEntries")
const { getEntry } = require("./getEntry")
const { createEntry } = require("./createEntry")
const { updateEntry } = require("./updateEntry")
const { deleteEntry } = require("./deleteEntry")

module.exports = {
    getEntries,
    getEntry,
    createEntry,
    updateEntry,
    deleteEntry
}
