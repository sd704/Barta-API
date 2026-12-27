const { User } = require("../../model/user")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const findUsersByName = async (req, res, next) => {
    const { username } = req.searchQuery
    const userBlockList = req.userBlockList

    // Prevents regex injection when building search patterns from user input
    // Pattern breakdown: [.*+?^${}()|[\]\\] matches 16 regex specials: . * + ? ^ $ { } ( ) | [ ] \
    const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    const searchText = new RegExp(escapeRegex(username.trim()), 'i') // Case-insensitive

    const users = await User.find({
        $and: [{
            // Should not be in Block List
            _id: { $nin: userBlockList }
        }, {
            // Match ANY of these:
            $or: [{ firstName: searchText }, { lastName: searchText }, { fullName: searchText }]
        }]
    }).select(PERSON_CARD_FIELDS).skip(req.pagination.skip).limit(req.pagination.limit).sort({ firstName: 1 }).lean()

    res.status(200).json({ message: `Search Complete`, data: users })
}

module.exports = { findUsersByName }
