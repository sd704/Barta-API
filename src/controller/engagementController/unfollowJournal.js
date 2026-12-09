const { retractFollow } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { stopFollowing } = require("../../services/engagementServices/followService")

// For DELETE "/api/journals/:jid/follow"
const unfollowJournal = async (req, res) => {
    const followerId = req.userObj._id
    const journalId = req.journal._id

    const result = await stopFollowing({ followerId, journalId })

    // Remove the follower from the author's follow group, and retract any notification that was sent to the author.
    runNotification(() => retractFollow({ journalId, authorId: result.authorId, followerId }))

    const target = result.revealTitle ? ` '${result.title}'` : ""
    const message = (result.previousStatus === "pending")
        ? `Your follow request${target} has been withdrawn`
        : `You unfollowed${target || " the journal"}`
    res.status(200).json({ message })
}

module.exports = { unfollowJournal }
