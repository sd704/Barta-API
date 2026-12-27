const { User } = require("../../model/user")
const { Connection } = require("../../model/connection")
const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const suggestedUsers = async (req, res, next) => {
    const userId = req.userObj._id
    const userBlockList = req.userBlockList

    const connectionList = await Connection.find({
        $or: [{ senderId: userId }, { receiverId: userId }]
    }).select(["senderId", "receiverId"]).lean()

    const hiddenUsers = new Set()
    connectionList.forEach((item) => {
        hiddenUsers.add(item.senderId.toString())
        hiddenUsers.add(item.receiverId.toString())
    })

    hiddenUsers.add(userId.toString())

    // Search users where ID -> Not In Array
    const searchResult = await User.find({
        _id: { $nin: [...hiddenUsers, ...userBlockList] }
    }).select(PERSON_CARD_FIELDS).skip(req.pagination.skip).limit(req.pagination.limit).lean()

    return res.status(200).json({ message: `List of connection suggestions`, data: searchResult })
}

module.exports = { suggestedUsers }
