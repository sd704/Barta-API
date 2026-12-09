const { BlockList } = require("../../model/blocklist")
const { blockedUserCard } = require("../../utils/publicProfileHelper")

const blockedUsers = async (req, res, next) => {
    const userId = req.userObj._id
    const searchResult = await BlockList.find({
        senderId: userId
    }).select("receiverId").populate("receiverId", "_id firstName lastName fullName pfp email").skip(req.pagination.skip).limit(req.pagination.limit).lean()
    const responseObj = searchResult.filter(item => item.receiverId).map(item => blockedUserCard(item.receiverId))
    return res.status(200).json({ message: `List of blocked users`, data: responseObj })
}

module.exports = { blockedUsers }
