const { Connection } = require("../model/connection")
const { blockedUserIds } = require("./journalReaderContextHelper")

// How many connections the reader shares with each of these people. Returns a Map of id string -> count, without the people who share none.
// Anyone in a block with the reader is not counted, the same as in the reader's own list of connections.
const countMutualConnections = async (readerId, personIds) => {
    const counts = new Map()
    if (!personIds.length) return counts

    const [own, blockedIds] = await Promise.all([
        Connection.find({ status: "accepted", $or: [{ senderId: readerId }, { receiverId: readerId }] }).select("senderId receiverId").lean(),
        blockedUserIds(readerId)
    ])

    const blocked = new Set(blockedIds.map(String))
    const friendIds = own
        .map(item => item.senderId.equals(readerId) ? item.receiverId : item.senderId)
        .filter(id => !blocked.has(id.toString()))
    if (!friendIds.length) return counts

    // Connections between one of these people and one of the reader's friends, whoever sent the request
    const shared = await Connection.find({
        status: "accepted",
        $or: [
            { senderId: { $in: personIds }, receiverId: { $in: friendIds } },
            { senderId: { $in: friendIds }, receiverId: { $in: personIds } }
        ]
    }).select("senderId receiverId").lean()

    const people = new Set(personIds.map(String))
    const friends = new Set(friendIds.map(String))
    const add = (person, friend) => {
        if (people.has(person) && friends.has(friend)) counts.set(person, (counts.get(person) ?? 0) + 1)
    }

    for (const item of shared) {
        const sender = item.senderId.toString()
        const receiver = item.receiverId.toString()
        add(sender, receiver)
        add(receiver, sender)
    }

    return counts
}

module.exports = { countMutualConnections }
