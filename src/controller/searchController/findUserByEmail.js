const { User } = require("../../model/user")
const { BlockList } = require("../../model/blocklist")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")
const { participantKey } = require("../../utils/participantKeyHelper")

const findUserByEmail = async (req, res, next) => {
    const { email } = req.searchQuery

    const result = await User.findOne({ email }).select(PERSON_CARD_FIELDS).lean()
    if (!result) {
        return res.status(404).json({ message: `User with email ${email} not found!` })
    }

    // A block in either direction looks the same as a missing email.
    const blocked = await BlockList.exists({ participants: participantKey(req.userObj._id, result._id) })
    if (blocked) {
        return res.status(404).json({ message: `User with email ${email} not found!` })
    }

    res.status(200).json({ message: `User found successfully`, data: result })
}

module.exports = { findUserByEmail }
