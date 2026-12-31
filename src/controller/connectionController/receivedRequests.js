const { receivedIds } = require("../../services/connectionServices/peopleIdsService")
const { readPeoplePage } = require("../../services/connectionServices/peoplePageService")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const receivedRequests = async (req, res, next) => {
    const ids = await receivedIds(req.userObj._id, req.userBlockList)
    const { data, nextCursor } = await readPeoplePage({
        idQuery: { $in: ids }, fields: PERSON_CARD_FIELDS, limit: req.pagination.limit, before: req.peopleCursor
    })
    return res.status(200).json({ message: `List of connection requests received`, data, nextCursor })
}

module.exports = { receivedRequests }
