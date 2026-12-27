const { PERSON_CARD_FIELDS } = require("../../utils/constant")

const getUserAndTarget = (req) => ({ userId: req.userObj._id, targetUserId: req.params.uid })

const formatResponse = (doc) => ({ sender: doc.senderId, receiver: doc.receiverId, status: doc.status, createdAt: doc.createdAt })

const formatResponse2 = (doc, status) => ({ sender: doc.senderId, receiver: doc.receiverId, status: status })

const populateUsers = (doc) => doc.populate([{ path: "senderId", select: PERSON_CARD_FIELDS }, { path: "receiverId", select: PERSON_CARD_FIELDS }])

module.exports = {
    getUserAndTarget,
    formatResponse,
    populateUsers,
    formatResponse2
}
