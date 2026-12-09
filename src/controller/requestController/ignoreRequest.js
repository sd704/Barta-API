const { Connection } = require("../../model/connection")
const { participantKey } = require("../../utils/participantKeyHelper")
const { getUserAndTarget, formatResponse, populateUsers } = require("./requestHelpers")

const ignoreRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // Check if connection exists either way
    const searchResult = await Connection.findOne({ participants: participantKey(userId, targetUserId) })

    if (searchResult) {
        await populateUsers(searchResult)
        return res.status(409).json({ message: `Connection already exists!`, data: formatResponse(searchResult) })
    }

    const connectionObj = { senderId: userId, receiverId: targetUserId, status: 'ignored' }
    const connectionRequest = new Connection(connectionObj)
    const savedObj = await connectionRequest.save()
    await populateUsers(savedObj)
    return res.status(200).json({ message: `Connection status set successfully!`, data: formatResponse(savedObj) })
}

module.exports = { ignoreRequest }
