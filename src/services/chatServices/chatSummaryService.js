const { Chat } = require("../../model/chat")

// One row per chat of this user: last message, unread count, and the id of the other person.
const findChatSummaries = (userId) => Chat.aggregate([
    { $match: { participants: userId } },
    {
        $addFields: {
            lastMessage: { $arrayElemAt: ["$messages", -1] },
            unreadCount: {
                $size: {
                    $filter: {
                        input: "$messages",
                        as: "message",
                        cond: { $and: [{ $ne: ["$$message.senderId", userId] }, { $eq: ["$$message.isRead", false] }] }
                    }
                }
            },
            // Taken from the stored ids, so a deleted account still has an id for /messages/:uid.
            peerId: {
                $arrayElemAt: [
                    { $filter: { input: "$participants", as: "id", cond: { $ne: ["$$id", userId] } } },
                    0
                ]
            }
        }
    },
    { $project: { unreadCount: 1, lastMessage: 1, peerId: 1 } }
])

module.exports = { findChatSummaries }
