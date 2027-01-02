const { countLibrary } = require("../../services/engagementServices/libraryService")

// For GET "/api/library/counts": how many followed journals and saved entries the reader can open
const getLibraryCounts = async (req, res) => {
    const data = await countLibrary(req.userObj._id)

    res.status(200).json({ message: "Library counts", data })
}

module.exports = { getLibraryCounts }
