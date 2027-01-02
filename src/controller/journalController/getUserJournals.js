const { cursorResponse } = require("../../utils/apiResponseHelper")
const { findReaderRelation, listJournalsForReader } = require("../../services/journalServices/userJournalListService")
const { getOwnJournals } = require("./getOwnJournals")

// For GET "/api/users/:uid/journals"
const getUserJournals = async (req, res) => {
    const authorId = req.params.uid
    const userId = req.userObj._id

    if (userId.equals(authorId)) return getOwnJournals(req, res)

    const relation = await findReaderRelation(userId, authorId)

    if (relation.blocked) return res.status(404).json({ message: "User not found!" })

    const { data, nextCursor, total } = await listJournalsForReader({
        userId,
        authorId,
        relation,
        ...req.journalQuery,
        ...req.list,
        limit: req.pagination.limit
    })

    res.status(200).json(cursorResponse("User journals", data, nextCursor, { total }))
}

module.exports = { getUserJournals }
