const { countPeople } = require("../../services/connectionServices/peopleIdsService")

// How many people each list holds. Named after the list routes.
const connectionCounts = async (req, res, next) => {
    const data = await countPeople(req.userObj._id, req.userBlockList)
    return res.status(200).json({ message: `Connection counts`, data })
}

module.exports = { connectionCounts }
