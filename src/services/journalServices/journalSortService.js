// For sorting using query
const SORTS = {
    updated: { pinned: -1, lastEntryAt: -1, updatedAt: -1 },
    alpha: { title: 1 },
    created: { createdAt: -1 },
    manual: { order: 1, createdAt: 1 }
}

module.exports = { SORTS }
