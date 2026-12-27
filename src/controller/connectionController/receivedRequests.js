const { Connection } = require("../../model/connection")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const receivedRequests = async (req, res, next) => {
    const userId = req.userObj._id
    const userBlockList = req.userBlockList

    const searchResult = await Connection.find({
        senderId: { $nin: userBlockList }, receiverId: userId, status: "interested"
    }).select("senderId").populate("senderId", PERSON_CARD_FIELDS).skip(req.pagination.skip).limit(req.pagination.limit).lean()

    // There can be a 'null' case, a user send a request, but the user does not exist anymore -> filter
    const responseObj = searchResult.filter(item => item.senderId).map(item => item.senderId)
    return res.status(200).json({ message: `List of connection requests received`, data: responseObj })
}

module.exports = { receivedRequests }
