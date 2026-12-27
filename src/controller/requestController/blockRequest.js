const { BlockList } = require("../../model/blocklist")
const { User } = require("../../model/user")
const { blockedUserCard } = require("../../utils/publicProfileHelper")
const { retractBetweenUsers } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { stopPresenceBetween } = require("../../realtime/presence")
const { getUserAndTarget } = require("./requestHelpers")

const blockRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // Check if connection request exists -> Done by blockListCheck middleware
    const targetUser = await User.findById(targetUserId).select("firstName lastName fullName pfp email")
    if (!targetUser) return res.status(404).json({ message: `User not found!` })

    const connectionObj = { senderId: userId, receiverId: targetUserId }
    const blockRequest = new BlockList(connectionObj)
    await blockRequest.save()
    stopPresenceBetween(userId, targetUserId)

    // Unblock does not bring these back.
    runNotification(() => retractBetweenUsers(userId, targetUserId))

    return res.status(200).json({
        message: `User blocked successfully!`,
        data: blockedUserCard(targetUser)
    })
}

module.exports = { blockRequest }
