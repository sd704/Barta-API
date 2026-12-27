const { runNotification } = require("../../services/notificationHelpers")
const { removeAcceptedConnection, retractRemovedConnection } = require("../../services/requestServices/connectionRemovalService")
const { stopPresenceBetween } = require("../../realtime/presence")
const { getUserAndTarget, formatResponse2, populateUsers } = require("./requestHelpers")

const removeConnection = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    const { removed, endedFollows } = await removeAcceptedConnection(userId, targetUserId)

    if (removed) {
        stopPresenceBetween(userId, targetUserId)
        await populateUsers(removed)

        runNotification(() => retractRemovedConnection(userId, targetUserId, endedFollows))

        return res.status(200).json({ message: `Connection removed successfully!`, data: formatResponse2(removed, "remove") })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

module.exports = { removeConnection }
