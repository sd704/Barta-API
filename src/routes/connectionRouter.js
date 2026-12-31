const { tokenAuth } = require("../middleware/tokenAuth")
const { pagination } = require('../middleware/pagination')
const { getBlockList } = require("../middleware/getBlockList")
const { validatePeopleCursor } = require("../middleware/peopleListValidation")
const { userIdFormat, requireUserExists } = require("../middleware/userIdValidation")
const {
    receivedRequests, sentRequests, existingConnections, suggestedUsers, blockedUsers, connectionCounts, getConnectionStatus
} = require("../controller/connectionController")

const express = require('express')
const connectionRouter = express.Router()

// The five lists are sorted by name and use cursor pagination: ?limit=&before=, answered with nextCursor.

// List of received connection requests (not accepted)
connectionRouter.get('/api/connections/received', tokenAuth, validatePeopleCursor, getBlockList, pagination, receivedRequests)

// List of sent connection requests (not accepted)
connectionRouter.get('/api/connections/sent', tokenAuth, validatePeopleCursor, getBlockList, pagination, sentRequests)

// List of existing connections
connectionRouter.get('/api/connections/accepted', tokenAuth, validatePeopleCursor, getBlockList, pagination, existingConnections)

// List of users who are not connected
connectionRouter.get('/api/connections/feed', tokenAuth, validatePeopleCursor, getBlockList, pagination, suggestedUsers)

// List of blocked users
connectionRouter.get('/api/connections/blocked', tokenAuth, validatePeopleCursor, pagination, blockedUsers)

// How many people each of the five lists holds
connectionRouter.get('/api/connections/counts', tokenAuth, getBlockList, connectionCounts)

// Get Connection details and Blocked details. A block from other person is 404 "User not found!".
connectionRouter.get('/api/connections/status/:uid', tokenAuth, userIdFormat, requireUserExists, getConnectionStatus)

module.exports = connectionRouter
