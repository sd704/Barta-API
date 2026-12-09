const { tokenAuth } = require("../middleware/tokenAuth")
const { pagination } = require('../middleware/pagination')
const { getBlockList } = require("../middleware/getBlockList")
const { userIdFormat, requireUserExists } = require("../middleware/userIdValidation")
const { receivedRequests, sentRequests, existingConnections, suggestedUsers, blockedUsers, getConnectionStatus } = require("../controller/connectionController")

const express = require('express')
const connectionRouter = express.Router()

// List of received connection requests (not accepted)
connectionRouter.get('/api/connections/received', tokenAuth, getBlockList, pagination, receivedRequests)

// List of sent connection requests (not accepted)
connectionRouter.get('/api/connections/sent', tokenAuth, getBlockList, pagination, sentRequests)

// List of existing connections
connectionRouter.get('/api/connections/accepted', tokenAuth, getBlockList, pagination, existingConnections)

// List of users who are not connected
connectionRouter.get('/api/connections/feed', tokenAuth, getBlockList, pagination, suggestedUsers)

// List of blocked users
connectionRouter.get('/api/connections/blocked', tokenAuth, pagination, blockedUsers)

// Get Connection details and Blocked details. A block from other person is 404 "User not found!".
connectionRouter.get('/api/connections/status/:uid', tokenAuth, userIdFormat, requireUserExists, getConnectionStatus)

module.exports = connectionRouter