const { BlockList } = require("../../model/blocklist")
const { participantKey } = require("../../utils/participantKeyHelper")
const { startPresenceBetween } = require("../../realtime/presence")
const { getUserAndTarget } = require("./requestHelpers")

const unblockRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // One block row per pair. senderId says who blocked whom.
    const block = await BlockList.findOne({ participants: participantKey(userId, targetUserId) })

    if (!block) return res.status(404).json({ message: `User not in blocklist!` })

    // If Logged in user is blocked.
    if (!block.senderId.equals(userId)) return res.status(404).json({ message: `User not found!` })

    await block.deleteOne()
    startPresenceBetween(userId, targetUserId) // in the background, and only if they are still friends
    return res.status(200).json({ message: `User un-blocked successfully!` })
}

module.exports = { unblockRequest }
