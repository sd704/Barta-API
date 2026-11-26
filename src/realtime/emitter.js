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

module.exports = { setIO, emitToUser }