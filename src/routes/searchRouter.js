const { tokenAuth } = require("../middleware/tokenAuth")
const { searchLimit } = require("../middleware/rateLimit")
const { pagination } = require('../middleware/pagination')
const { getBlockList } = require("../middleware/getBlockList")
const { validatePeopleCursor } = require("../middleware/peopleListValidation")
const { validateNameSearch, validateSuggestionSearch, validateEmailSearch, validateIdSearch } = require("../middleware/searchValidation")
const { findUsersByName, findNameSuggestions, findUserByEmail, findUserById } = require("../controller/searchController")
const express = require('express')
const searchRouter = express.Router()

// Search users using name, with cursor pagination. filter is optional.
// /api/search/username?username=Max&filter=connected&limit=10&before=
searchRouter.get('/api/search/username', tokenAuth, searchLimit, validateNameSearch, validatePeopleCursor, getBlockList, pagination, findUsersByName)

// Names to suggest while typing
// /api/search/suggestions?username=Ma
searchRouter.get('/api/search/suggestions', tokenAuth, searchLimit, validateSuggestionSearch, getBlockList, findNameSuggestions)

// Search user using email
// /api/search/email?email=test@gmail.com
searchRouter.get('/api/search/email', tokenAuth, searchLimit, validateEmailSearch, findUserByEmail)

// Gets user data and connection status with logged in user
// /api/search/id?id=685346828
searchRouter.get('/api/search/id', tokenAuth, searchLimit, validateIdSearch, findUserById)

module.exports = searchRouter
