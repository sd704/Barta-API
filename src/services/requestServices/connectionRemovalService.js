const { Connection } = require("../../model/connection")
const { Journal } = require("../../model/journal")
const { Follow } = require("../../model/follow")
const { participantKey } = require("../../utils/participantKeyHelper")
const { decrementFollowerCount } = require("../followCounterHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { retract, retractFollow } = require("../notificationRetractService")
const { dedupKeyFor } = require("../notificationHelpers")

// Deletes the accepted connection and the friends-only follows it supported, in one transaction.
// Returns { removed, endedFollows }. removed is null when there was no accepted connection.
const removeAcceptedConnection = async (userId, targetUserId) => {
    const participants = participantKey(userId, targetUserId)

    // Follows this removal ended. Reset on each try, because a retry runs the work again.
    let endedFollows = []

    const removed = await runInTransaction(async session => {
        endedFollows = []
        const connection = await Connection.findOneAndDelete({ participants, status: "accepted" }, { session })
        if (!connection) return null

        // Each person may follow the other's friends-only journals. Those follows end with the friendship.
        // Public, selected, subscribed, and private follows stay.
        const journals = await Journal.find({ authorId: { $in: [userId, targetUserId] }, visibility: "friends" }).select("_id authorId").session(session)

        for (const journal of journals) {
            const followerId = journal.authorId.equals(userId) ? targetUserId : userId
            const deleted = await Follow.findOneAndDelete({ followerId, journalId: journal._id }, { session })
            if (deleted) {
                endedFollows.push({ journalId: journal._id, authorId: journal.authorId, followerId })
            }

            if (deleted?.status === "active") {
                await decrementFollowerCount(journal._id, session)
            }
        }

        return connection
    })

    return { removed, endedFollows }
}

// The request and accepted rows from this friendship, on both sides, and the friends-only follows it ended.
const retractRemovedConnection = async (userId, targetUserId, endedFollows) => {
    await retract({
        $or: [
            { recipientId: userId, dedupKey: { $in: [dedupKeyFor.connectionRequest(targetUserId), dedupKeyFor.connectionAccepted(targetUserId)] } },
            { recipientId: targetUserId, dedupKey: { $in: [dedupKeyFor.connectionRequest(userId), dedupKeyFor.connectionAccepted(userId)] } }
        ]
    })

    for (const follow of endedFollows) {
        await retractFollow(follow)
    }
}

module.exports = {
    removeAcceptedConnection,
    retractRemovedConnection
}
