const { Journal } = require("../../model/journal")

// For GET "/api/journals/counts": the totals over all of the user's journals, which one page of the list cannot give
const getJournalCounts = async (req, res) => {
    const [counts] = await Journal.aggregate([
        { $match: { authorId: req.userObj._id } },
        {
            $group: {
                _id: null,
                journals: { $sum: 1 },
                entries: { $sum: "$entryCount" },
                active: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } }
            }
        },
        { $project: { _id: 0 } }
    ])

    res.status(200).json({ message: "Journal counts", data: counts ?? { journals: 0, entries: 0, active: 0 } })
}

module.exports = { getJournalCounts }
