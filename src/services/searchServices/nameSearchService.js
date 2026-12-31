const { User } = require("../../model/user")
const { Connection } = require("../../model/connection")
const { BlockList } = require("../../model/blocklist")
const { participantKey } = require("../../utils/participantKeyHelper")
const { blockedUserCard } = require("../../utils/publicProfileHelper")
const { receivedIds, sentIds, acceptedIds, blockedIds, hiddenFromFeedIds } = require("../connectionServices/peopleIdsService")

// The search text is plain text, not a pattern
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Ids of the people whose name has a word that starts with the text. text is already lowercase.
const matchingIds = async (text, idQuery) => {
    const users = await User.find({ nameStarts: new RegExp(`^${escapeRegex(text)}`), _id: idQuery }).select("_id").lean()
    return users.map(user => user._id)
}

// The condition on _id that each filter adds, the same rules as the lists of the People page
const FILTER_IDS = {
    discover: async (userId, blockList) => ({ $nin: await hiddenFromFeedIds(userId, blockList) }),
    received: async (userId, blockList) => ({ $in: await receivedIds(userId, blockList) }),
    pending: async (userId, blockList) => ({ $in: await sentIds(userId, blockList) }),
    connected: async (userId, blockList) => ({ $in: await acceptedIds(userId, blockList) }),
    blocked: async (userId) => ({ $in: await blockedIds(userId) })
}

// Everyone except the user and the people who blocked them. People the user blocked stay.
const everyoneIds = async (userId) => {
    const blocks = await BlockList.find({ receiverId: userId }).select("senderId").lean()
    return { $nin: [userId, ...blocks.map(block => block.senderId)] }
}

// All ids that match a name search. filter: one of SEARCH_FILTERS, or null for everyone.
const searchPeopleIds = async (userId, blockList, text, filter) => {
    const idQuery = await (filter ? FILTER_IDS[filter] : everyoneIds)(userId, blockList)
    return matchingIds(text, idQuery)
}

// Adds connectionData to each card, in the shape /search/id sends. A person the user blocked gets the small card.
const withConnectionData = async (userId, people) => {
    const participants = { $in: people.map(person => participantKey(userId, person._id)) }
    const [connections, blocks] = await Promise.all([
        Connection.find({ participants }).select("participants status senderId").lean(),
        BlockList.find({ participants, senderId: userId }).select("participants").lean()
    ])
    const connectionByKey = new Map(connections.map(item => [item.participants, item]))
    const blockedKeys = new Set(blocks.map(item => item.participants))

    return people.map(person => {
        const key = participantKey(userId, person._id)
        const connection = connectionByKey.get(key)
        const blockedByMe = blockedKeys.has(key)
        return {
            ...(blockedByMe ? blockedUserCard(person) : person),
            connectionData: { status: connection?.status ?? null, senderId: connection?.senderId ?? null, blockedByMe }
        }
    })
}

module.exports = {
    matchingIds,
    searchPeopleIds,
    withConnectionData
}
