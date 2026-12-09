const { SAFE_DATA } = require("../../utils/constant")

const getUserAndTarget = (req) => ({ userId: req.userObj._id, targetUserId: req.params.uid })

const formatResponse = (doc) => ({ sender: doc.senderId, receiver: doc.receiverId, status: doc.status, createdAt: doc.createdAt })

const formatResponse2 = (doc, status) => ({ sender: doc.senderId, receiver: doc.receiverId, status: status })

const populateUsers = (doc) => doc.populate([{ path: "senderId", select: SAFE_DATA }, { path: "receiverId", select: SAFE_DATA }])

module.exports = {
    getUserAndTarget,
    formatResponse,
    populateUsers,
    formatResponse2
}
