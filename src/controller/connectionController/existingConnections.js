const { Connection } = require("../../model/connection")
const { SAFE_DATA } = require("../../utils/constant")

const existingConnections = async (req, res, next) => {
    const userId = req.userObj._id
    const userBlockList = req.userBlockList

    const searchResult = await Connection.find({
        status: "accepted",
        $or: [{ senderId: userId, receiverId: { $nin: userBlockList } }, { senderId: { $nin: userBlockList }, receiverId: userId }]
    }).populate("senderId", SAFE_DATA).populate("receiverId", SAFE_DATA).skip(req.pagination.skip).limit(req.pagination.limit).lean()
    const responseObj = searchResult.filter(item => item.senderId && item.receiverId)
        .map(item => item.senderId._id.equals(userId) ? item.receiverId : item.senderId)
    return res.status(200).json({ message: `List of connected users`, data: responseObj })
}

module.exports = { existingConnections }
