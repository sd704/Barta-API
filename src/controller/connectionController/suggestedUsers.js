const { hiddenFromFeedIds } = require("../../services/connectionServices/peopleIdsService")
const { readPeoplePage } = require("../../services/connectionServices/peoplePageService")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const suggestedUsers = async (req, res, next) => {
    const hiddenIds = await hiddenFromFeedIds(req.userObj._id, req.userBlockList)
    const { data, nextCursor } = await readPeoplePage({
        idQuery: { $nin: hiddenIds }, fields: PERSON_CARD_FIELDS, limit: req.pagination.limit, before: req.peopleCursor
    })
    return res.status(200).json({ message: `List of connection suggestions`, data, nextCursor })
}

module.exports = { suggestedUsers }
