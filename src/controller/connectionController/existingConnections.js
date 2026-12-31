const { acceptedIds } = require("../../services/connectionServices/peopleIdsService")
const { readPeoplePage } = require("../../services/connectionServices/peoplePageService")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const existingConnections = async (req, res, next) => {
    const ids = await acceptedIds(req.userObj._id, req.userBlockList)
    const { data, nextCursor } = await readPeoplePage({
        idQuery: { $in: ids }, fields: PERSON_CARD_FIELDS, limit: req.pagination.limit, before: req.peopleCursor
    })
    return res.status(200).json({ message: `List of connected users`, data, nextCursor })
}

module.exports = { existingConnections }
