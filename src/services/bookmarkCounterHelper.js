const { Entry } = require("../model/entry")
const { createCounter } = require("./counterHelper")

const {
    increment: incrementBookmarkCount,
    decrement: decrementBookmarkCount
} = createCounter(Entry, "bookmarkCount")

module.exports = { incrementBookmarkCount, decrementBookmarkCount }

