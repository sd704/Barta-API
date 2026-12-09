const { Connection } = require("../../model/connection")
const { SAFE_DATA } = require("../../utils/constant")

const sentRequests = async (req, res, next) => {
    const userId = req.userObj._id
    const userBlockList = req.userBlockList

    const searchResult = await Connection.find({
        senderId: userId, receiverId: { $nin: userBlockList }, status: "interested"
    }).select("receiverId").populate("receiverId", SAFE_DATA).skip(req.pagination.skip).limit(req.pagination.limit).lean()
    const responseObj = searchResult.filter(item => item.receiverId).map(item => item.receiverId)
    return res.status(200).json({ message: `List of connection requests sent`, data: responseObj })
}

module.exports = { sentRequests }
