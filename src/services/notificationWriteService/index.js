const { notify } = require("./notify")
const { notifyJournalFollowersOfEntry, notifyJourneyCompleted, notifyAccessChange, notifyJournalCreated } = require("./journalEvents")
const { notifyJournalDeleted } = require("./journalDeleted")
const { markAccepted } = require("./markAccepted")
const { addLikeNotification } = require("./likeGroup")
const { addFollowGroupNotification } = require("./followGroup")

module.exports = {
    notify,
    notifyJournalFollowersOfEntry,
    notifyJourneyCompleted,
    notifyAccessChange,
    notifyJournalDeleted,
    notifyJournalCreated,
    markAccepted,
    addLikeNotification,
    addFollowGroupNotification
}
