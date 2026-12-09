const { Chat } = require("../../model/chat")
const { participantKey } = require("../../utils/participantKeyHelper")

// Get messages between 2 users. Profiles are not included. A deleted account can still have chats.
// uid already checked and lowercased by userIdFormat.
const getMessages = async (req, res) => {
    const targetUserId = req.params.uid

    const chat = await Chat.findOne({ participantsKey: participantKey(req.userObj._id, targetUserId) })
        .select("messages").lean()

    if (!chat) return res.status(404).json({ message: "No messages found!" })

    res.status(200).json({
        message: "Messages",
        data: { chatId: chat._id, uid: targetUserId, messages: chat.messages }
    })
}

module.exports = { getMessages }
