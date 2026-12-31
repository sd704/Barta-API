const { Connection } = require("../../model/connection")
const { BlockList } = require("../../model/blocklist")
const { User } = require("../../model/user")

const otherPerson = (item, userId) => item.senderId.equals(userId) ? item.receiverId : item.senderId

// The other person in each of the user's connections that match. Anyone in blockList (a block in either direction) is left out.
const connectedPersonIds = async (userId, query, blockList) => {
    const blocked = new Set(blockList.map(String))
    const connections = await Connection.find(query).select("senderId receiverId").lean()
    return connections.map(item => otherPerson(item, userId)).filter(id => !blocked.has(id.toString()))
}

const receivedIds = (userId, blockList) => connectedPersonIds(userId, { receiverId: userId, status: "interested" }, blockList)
const sentIds = (userId, blockList) => connectedPersonIds(userId, { senderId: userId, status: "interested" }, blockList)
const acceptedIds = (userId, blockList) => connectedPersonIds(userId, { status: "accepted", $or: [{ senderId: userId }, { receiverId: userId }] }, blockList)

// Only the people this user blocked, not the ones who blocked them
const blockedIds = async (userId) => {
    const blocks = await BlockList.find({ senderId: userId }).select("receiverId").lean()
    return blocks.map(item => item.receiverId)
}

// Everyone the feed leaves out: the user, anyone with a connection of any status (ignored too), and any block
const hiddenFromFeedIds = async (userId, blockList) => {
    const known = await connectedPersonIds(userId, { $or: [{ senderId: userId }, { receiverId: userId }] }, blockList)
    return [userId, ...known, ...blockList]
}

// The size of every people list. Deleted accounts are not counted, because the lists do not show them.
const countPeople = async (userId, blockList) => {
    const [received, sent, accepted, blocked, hidden] = await Promise.all([
        receivedIds(userId, blockList), sentIds(userId, blockList), acceptedIds(userId, blockList), blockedIds(userId), hiddenFromFeedIds(userId, blockList)
    ])

    // hidden holds every id of the other four lists, so one query is enough
    const [users, allUsers] = await Promise.all([
        User.find({ _id: { $in: hidden } }).select("_id").lean(),
        User.estimatedDocumentCount() // Reads the collection's stored count. Counting the feed itself would read every user.
    ])
    const existing = new Set(users.map(user => user._id.toString()))
    const count = ids => ids.filter(id => existing.has(id.toString())).length

    return {
        received: count(received),
        sent: count(sent),
        accepted: count(accepted),
        feed: Math.max(allUsers - existing.size, 0),
        blocked: count(blocked)
    }
}

module.exports = {
    receivedIds,
    sentIds,
    acceptedIds,
    blockedIds,
    hiddenFromFeedIds,
    countPeople
}
