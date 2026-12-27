const { User } = require("../model/user")
const { participantKey } = require("../utils/participantKeyHelper")
const { loadRelationships } = require("../services/journalReaderContextHelper")
const { getIO, accountRoom } = require("./emitter")

// Who is online, and who may see it. Only accepted friends with no block in either direction see each other's status.

// userId -> ids of the sockets that sent joinRoom. A Set counts each socket once.
const onlineUsers = new Map()

const presenceRoom = (userId) => `presence:${userId}`

const isOnline = (userId) => onlineUsers.has(userId)

// Returns false when this socket was already counted
const addOnlineSocket = (userId, socketId) => {
    const sockets = onlineUsers.get(userId) ?? new Set()
    if (sockets.has(socketId)) return false

    onlineUsers.set(userId, sockets.add(socketId))
    return true
}

// Returns true when this was the user's last socket. A socket that never sent joinRoom was not counted, so it changes nothing.
const removeOnlineSocket = (userId, socketId) => {
    const sockets = onlineUsers.get(userId)
    if (!sockets?.delete(socketId) || sockets.size) return false

    onlineUsers.delete(userId)
    return true
}

// The status of each id this viewer may see. All ids must be lowercase strings.
const visiblePresence = async (viewerId, userIds) => {
    const users = await User.find({ _id: { $in: userIds } }).select("lastSeen").lean()
    const lastSeenOf = new Map(users.map(user => [user._id.toString(), user.lastSeen]))

    // Read last, so the callers join the rooms right after the check
    const { blocked, friends } = await loadRelationships(viewerId, userIds)

    return userIds
        .filter(uid => {
            const key = participantKey(viewerId, uid)
            return friends.has(key) && !blocked.has(key)
        })
        .map(uid => ({ uid, status: isOnline(uid), lastSeen: lastSeenOf.get(uid) }))
}

// After an accept or an unblock: both people see each other's status, if they are friends and nobody is blocked.
// Runs in the background, so a failure is only logged.
const startPresenceBetween = async (userId, otherUserId) => {
    const io = getIO()
    if (!io) return

    const pair = [userId.toString(), otherUserId.toString()]
    try {
        for (const [viewerId, uid] of [pair, [...pair].reverse()]) {
            const [presence] = await visiblePresence(viewerId, [uid])
            if (!presence) return

            io.in(accountRoom(viewerId)).socketsJoin(presenceRoom(uid))
            io.to(accountRoom(viewerId)).emit("presence:update", presence)
        }
    } catch (err) {
        console.error("PRESENCE_ERROR", err)
    }
}

// After an unfriend or a block: neither person gets the other's status again. The last update clears the online dot they still show.
const stopPresenceBetween = (userId, otherUserId) => {
    const io = getIO()
    if (!io) return

    const pair = [userId.toString(), otherUserId.toString()]
    for (const [viewerId, uid] of [pair, [...pair].reverse()]) {
        io.in(accountRoom(viewerId)).socketsLeave(presenceRoom(uid))
        io.to(accountRoom(viewerId)).emit("presence:update", { uid, status: false })
    }
}

module.exports = {
    presenceRoom,
    isOnline,
    addOnlineSocket,
    removeOnlineSocket,
    visiblePresence,
    startPresenceBetween,
    stopPresenceBetween
}
