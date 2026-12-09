const { User } = require("../../model/user")
const { BlockList } = require("../../model/blocklist")
const { Connection } = require("../../model/connection")
const { participantKey } = require("../../utils/participantKeyHelper")
const { blockedUserCard } = require("../../utils/publicProfileHelper")

const findUserById = async (req, res, next) => {
    const userId = req.userObj._id
    const { id } = req.searchQuery

    if (userId.equals(id)) { return res.status(400).json({ message: "Invalid request" }) }

    const result = await User.findById(id)
    if (!result) { return res.status(404).json({ message: `User not found!` }) }

    const participants = participantKey(userId, result._id)

    // Run Parallel
    const [existing, blocked] = await Promise.all([
        Connection.findOne({ participants }).lean(),
        BlockList.findOne({ participants }).lean(),
    ])

    // BlockList Check. A block from them hides the user, a block from me is shown as blockedByMe.
    if (blocked && !blocked.senderId.equals(userId)) { return res.status(404).json({ message: `User not found!` }) }

    const userData = blocked ? blockedUserCard(result) : result.filterSafeData()

    // Attaching connection status
    const data = {
        ...userData,
        connectionData: {
            status: existing ? existing.status : null,
            senderId: existing ? existing.senderId : null,
            blockedByMe: Boolean(blocked)
        }
    }

    res.status(200).json({ message: `User found successfully`, data })
}

module.exports = { findUserById }
