const { followJournal } = require("./followJournal")
const { unfollowJournal } = require("./unfollowJournal")
const { getFollowers } = require("./getFollowers")
const { reviewFollower } = require("./reviewFollower")
const { approveAllFollowers } = require("./approveAllFollowers")
const { likeEntry } = require("./likeEntry")
const { unlikeEntry } = require("./unlikeEntry")
const { saveEntry } = require("./saveEntry")
const { unsaveEntry } = require("./unsaveEntry")
const { getFollowedJournals } = require("./getFollowedJournals")
const { getSavedEntries } = require("./getSavedEntries")
const { getLibraryCounts } = require("./getLibraryCounts")

module.exports = {
    followJournal,
    unfollowJournal,
    getFollowers,
    reviewFollower,
    approveAllFollowers,
    likeEntry,
    unlikeEntry,
    saveEntry,
    unsaveEntry,
    getFollowedJournals,
    getSavedEntries,
    getLibraryCounts
}
