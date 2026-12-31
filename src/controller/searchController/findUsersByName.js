const { searchPeopleIds, withConnectionData } = require("../../services/searchServices/nameSearchService")
const { readPeoplePage } = require("../../services/connectionServices/peoplePageService")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

// People by name, in name order. The first page also says how many there are in total.
const findUsersByName = async (req, res, next) => {
    const userId = req.userObj._id
    const { username, filter } = req.searchQuery

    const ids = await searchPeopleIds(userId, req.userBlockList, username, filter)
    const { data, nextCursor } = await readPeoplePage({
        idQuery: { $in: ids }, fields: PERSON_CARD_FIELDS, limit: req.pagination.limit, before: req.peopleCursor
    })

    res.status(200).json({
        message: `Search Complete`,
        data: await withConnectionData(userId, data),
        nextCursor,
        ...(req.peopleCursor ? {} : { total: ids.length })
    })
}

module.exports = { findUsersByName }
