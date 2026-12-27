const { Connection } = require("../../model/connection")
const { BlockList } = require("../../model/blocklist")
const { participantKey } = require("../../utils/participantKeyHelper")

const getConnectionStatus = async (req, res, next) => {
    const userId = req.userObj._id
    const targetUserId = req.params.uid
    const participants = participantKey(userId, targetUserId)

    // Run Parallel
    const [existing, block] = await Promise.all([
        Connection.findOne({ participants }).lean(),
        BlockList.findOne({ participants }).lean()
    ])

    // A block from them hides the user, the same as a missing account. A block from me stays visible as isBlocked.
    if (block && !block.senderId.equals(userId)) {
        return res.status(404).json({ message: `User not found!` })
    }

    const data = existing ? {
        senderId: existing.senderId, receiverId: existing.receiverId, status: existing.status, isBlocked: Boolean(block)
    } : {
        status: null, isBlocked: Boolean(block)
    }

    res.status(200).json({ message: `Connection Details`, data })
}

module.exports = { getConnectionStatus }
