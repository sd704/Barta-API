const { paginatedResponse } = require("../../utils/apiResponseHelper")
const { findReaderRelation, listJournalsForReader } = require("../../services/journalServices/userJournalListService")
const { getOwnJournals } = require("./getOwnJournals")

// For GET "/api/users/:uid/journals"
const getUserJournals = async (req, res) => {
    const authorId = req.params.uid
    const userId = req.userObj._id
    const { page, limit, skip } = req.pagination

    if (userId.equals(authorId)) return getOwnJournals(req, res)

    const relation = await findReaderRelation(userId, authorId)

    if (relation.blocked) return res.status(404).json({ message: "User not found!" })

    const { data, total } = await listJournalsForReader({
        userId,
        authorId,
        relation,
        status: req.query.status,
        sortName: req.journalSort,
        skip,
        limit
    })

    res.status(200).json(paginatedResponse("User journals", data, total, page, limit))
}

module.exports = { getUserJournals }
