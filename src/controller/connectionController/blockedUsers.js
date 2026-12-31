const { blockedIds } = require("../../services/connectionServices/peopleIdsService")
const { readPeoplePage } = require("../../services/connectionServices/peoplePageService")
const { blockedUserCard } = require("../../utils/publicProfileHelper")

const blockedUsers = async (req, res, next) => {
    const ids = await blockedIds(req.userObj._id)
    const { data, nextCursor } = await readPeoplePage({
        idQuery: { $in: ids }, fields: "_id firstName lastName fullName pfp email", limit: req.pagination.limit, before: req.peopleCursor
    })
    return res.status(200).json({ message: `List of blocked users`, data: data.map(blockedUserCard), nextCursor })
}

module.exports = { blockedUsers }
