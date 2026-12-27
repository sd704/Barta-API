// Holds the Socket.IO server created in config/socket.js.
// Controllers and the notification service emit through here, so they never import the socket module.

let io = null

// Gets imported in 'config/socket.js' and set 'io' to server
const setIO = (socketServer) => {
    io = socketServer
}

// A user with no open socket is simply not in the room. Socket.IO drops the event, and the stored data is still there for the next fetch.
const emitToUser = (userId, event, payload) => {

    // Do nothing if socket is not setup
    if (!io || !userId) return

    // Every user joins a room with their own id. Send event and payload to that room
    io.to(userId.toString()).emit(event, payload)
}

const getIO = () => io

// Every open socket is in these two rooms from the moment it connects. They are used to close sockets, and to move them in or out of a presence room.
const accountRoom = (userId) => `account:${userId}`
const loginRoom = (token) => `login:${token}` // one login, so every tab of one browser

// Account deleted: every tab on every device
const closeAccountSockets = (userId) => {
    if (io && userId) io.in(accountRoom(userId)).disconnectSockets(true)
}

// Logged out: only the tabs of this login. Other devices stay connected.
const closeLoginSockets = (token) => {
    if (io && token) io.in(loginRoom(token)).disconnectSockets(true)
}

module.exports = { setIO, getIO, emitToUser, accountRoom, loginRoom, closeAccountSockets, closeLoginSockets }