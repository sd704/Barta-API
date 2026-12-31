const { User } = require("../../model/user")
const { matchingIds } = require("../../services/searchServices/nameSearchService")
const { NAME_COLLATION, SUGGESTION_LIMIT } = require("../../utils/constant")

// A few different full names for the search box, and nothing else about the people.
// Left out: the user, and anyone in a block with them.
const findNameSuggestions = async (req, res, next) => {
    const ids = await matchingIds(req.searchQuery.username, { $nin: [req.userObj._id, ...req.userBlockList] })

    // With the collation, "John Smith" and "john smith" are one name
    const names = await User.aggregate([
        { $match: { _id: { $in: ids } } },
        { $group: { _id: "$fullName" } },
        { $sort: { _id: 1 } },
        { $limit: SUGGESTION_LIMIT }
    ]).collation(NAME_COLLATION)

    res.status(200).json({ message: `Suggestions`, data: names.map(name => name._id) })
}

module.exports = { findNameSuggestions }
