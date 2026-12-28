const { SOCKET_LIMIT_WINDOW_MS, SOCKET_LIMITS } = require("../utils/constant")

// "<userId>|<event>" -> how often it was sent in this window. Kept per user, so opening more sockets does not raise the limit.
const counts = new Map()

setInterval(() => counts.clear(), SOCKET_LIMIT_WINDOW_MS).unref() // unref: this timer does not keep the process running

// Counts the event. False when the user has sent it too often, then the event is ignored.
const allowEvent = (userId, event) => {
    if (!Object.hasOwn(SOCKET_LIMITS, event)) return false // No handler for it. Not counted, so made-up names cannot fill the map.

    const key = `${userId}|${event}`
    const count = (counts.get(key) ?? 0) + 1
    counts.set(key, count)
    return count <= SOCKET_LIMITS[event]
}

module.exports = { allowEvent }
