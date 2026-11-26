const { Connection } = require("../model/connection")
const { BlockList } = require("../model/blocklist")
const { User } = require("../model/user")
const { Journal } = require("../model/journal")
const { Follow } = require("../model/follow")
const { SAFE_DATA } = require("../utils/constant")
const { participantKey } = require("../utils/participantKey")
const { decrementFollowerCount } = require("../services/followCounter")
const { runInTransaction } = require("../utils/transaction")
const { blockedUserCard } = require("../utils/publicProfile")
const { notify, markAccepted } = require("../services/notificationWriteService")
const { retract, retractBetweenUsers, retractFollow } = require("../services/notificationRetractService")
const { dedupKeyFor, runNotification } = require("../services/notificationHelpers")


// Helper Functions
const getUserAndTarget = (req) => ({ userId: req.userObj._id, targetUserId: req.params.uid })
const formatResponse = (doc) => ({ sender: doc.senderId, receiver: doc.receiverId, status: doc.status, createdAt: doc.createdAt })
const formatResponse2 = (doc, status) => ({ sender: doc.senderId, receiver: doc.receiverId, status: status })
const populateUsers = (doc) => doc.populate([{ path: "senderId", select: SAFE_DATA }, { path: "receiverId", select: SAFE_DATA }])


// Controllers

const sendConnectRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)
    const participants = participantKey(userId, targetUserId)

    // Check if connection exists either way
    const existing = await Connection.findOne({ participants, status: { $in: ['accepted', 'interested'] } })

    if (existing) {
        await populateUsers(existing)
        return res.status(409).json({ message: `Connection already exists!`, data: formatResponse(existing) })
    }

    // Upsert is an atomic MongoDB operation that updates a document if it exists or inserts a new document if it doesn’t,
    // eliminating the need for separate existence checks and preventing race conditions.
    // We let ignored and rejected users to send request again. We update the old connection request (ignored/rejected)
    const connectionObj = await Connection.findOneAndUpdate(
        { participants },
        { $set: { senderId: userId, receiverId: targetUserId, status: 'interested' } },
        { returnDocument: "after", upsert: true, runValidators: true }
    )

    await populateUsers(connectionObj)

    // Notify receiver about this connection request. If the receiver has blocked the sender, the notification will not be sent.    
    runNotification(() => notify({
        type: "connection_request",
        recipientIds: [targetUserId],
        actorId: userId,
        dedupKey: dedupKeyFor.connectionRequest(userId)
    }))

    return res.status(200).json({ message: `Connection request sent successfully!`, data: formatResponse(connectionObj) })
}

const ignoreRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // Check if connection exists either way
    const searchResult = await Connection.findOne({ participants: participantKey(userId, targetUserId) })

    if (searchResult) {
        await populateUsers(searchResult)
        return res.status(409).json({ message: `Connection already exists!`, data: formatResponse(searchResult) })
    }

    const connectionObj = { senderId: userId, receiverId: targetUserId, status: 'ignored' }
    const connectionRequest = new Connection(connectionObj)
    const savedObj = await connectionRequest.save()
    await populateUsers(savedObj)
    return res.status(200).json({ message: `Connection status set successfully!`, data: formatResponse(savedObj) })
}

const acceptRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // Check if connection request exists, if its "interested", updated to "accepted"
    const updated = await Connection.findOneAndUpdate(
        { senderId: targetUserId, receiverId: userId, status: "interested" },
        { status: "accepted" },
        { runValidators: true, returnDocument: "after" }
    )

    if (updated) {
        await populateUsers(updated)

        runNotification(async () => {

            // Mark request accepted in receiver's notification list
            await markAccepted({ recipientId: userId, dedupKey: dedupKeyFor.connectionRequest(targetUserId) })

            // Notify sender this request was accepted
            await notify({
                type: "connection_accepted",
                recipientIds: [targetUserId],
                actorId: userId,
                dedupKey: dedupKeyFor.connectionAccepted(userId)
            })
        })

        return res.status(200).json({ message: `Connection request accepted!`, data: formatResponse(updated) })
    }

    // If not updated, check if it was already accepted
    const existing = await Connection.findOne({ senderId: targetUserId, receiverId: userId, status: "accepted" })

    if (existing) {
        await populateUsers(existing)
        return res.status(409).json({ message: `Connection request already accepted!`, data: formatResponse(existing) })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

const rejectRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    const deleted = await Connection.findOneAndDelete({ senderId: targetUserId, receiverId: userId, status: "interested" })

    if (deleted) {
        await populateUsers(deleted)

        // Delete the connection_request row in receivers notification list.
        runNotification(() => retract({ recipientId: userId, dedupKey: dedupKeyFor.connectionRequest(targetUserId) }))

        return res.status(200).json({ message: `Connection request rejected!`, data: formatResponse2(deleted, "rejected") })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

const withdrawRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    const deleted = await Connection.findOneAndDelete({ senderId: userId, receiverId: targetUserId, status: "interested" })

    if (deleted) {

        // Even though the document is deleted from DB, the returned object is still a full Mongoose document in memory. So populate works fine.
        await populateUsers(deleted)

        // Delete the connection_request row in receivers notification list.
        runNotification(() => retract({ recipientId: targetUserId, dedupKey: dedupKeyFor.connectionRequest(userId) }))

        return res.status(200).json({ message: `Connection request withdrawn!`, data: formatResponse2(deleted, "withdraw") })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

const removeConnection = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)
    const participants = participantKey(userId, targetUserId)

    // Follows this removal ended. Reset on each try, because a retry runs the work again.
    let endedFollows = []

    const removed = await runInTransaction(async session => {
        endedFollows = []
        const connection = await Connection.findOneAndDelete({ participants, status: "accepted" }, { session })
        if (!connection) return null

        // Each person may follow the other's friends-only journals. Those follows end with the friendship.
        // Public, selected, subscribed, and private follows stay.
        const journals = await Journal.find({ authorId: { $in: [userId, targetUserId] }, visibility: "friends" }).select("_id authorId").session(session)

        for (const journal of journals) {
            const followerId = journal.authorId.equals(userId) ? targetUserId : userId
            const deleted = await Follow.findOneAndDelete({ followerId, journalId: journal._id }, { session })
            if (deleted) {
                endedFollows.push({ journalId: journal._id, authorId: journal.authorId, followerId })
            }

            if (deleted?.status === "active") {
                await decrementFollowerCount(journal._id, session)
            }
        }

        return connection
    })

    if (removed) {
        await populateUsers(removed)

        // The request and accepted rows from this friendship, on both sides, and the friends-only follows it ended.
        runNotification(async () => {
            await retract({
                $or: [
                    { recipientId: userId, dedupKey: { $in: [dedupKeyFor.connectionRequest(targetUserId), dedupKeyFor.connectionAccepted(targetUserId)] } },
                    { recipientId: targetUserId, dedupKey: { $in: [dedupKeyFor.connectionRequest(userId), dedupKeyFor.connectionAccepted(userId)] } }
                ]
            })

            for (const follow of endedFollows) {
                await retractFollow(follow)
            }
        })

        return res.status(200).json({ message: `Connection removed successfully!`, data: formatResponse2(removed, "remove") })
    }

    return res.status(404).json({ message: `Connection does not exist!` })
}

const blockRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // Check if connection request exists -> Done by blockListCheck middleware
    const targetUser = await User.findById(targetUserId).select("firstName lastName fullName pfp email")
    if (!targetUser) return res.status(404).json({ message: `User not found!` })

    const connectionObj = { senderId: userId, receiverId: targetUserId }
    const blockRequest = new BlockList(connectionObj)
    await blockRequest.save()

    // Unblock does not bring these back.
    runNotification(() => retractBetweenUsers(userId, targetUserId))

    return res.status(200).json({
        message: `User blocked successfully!`,
        data: blockedUserCard(targetUser)
    })
}

const unblockRequest = async (req, res, next) => {
    const { userId, targetUserId } = getUserAndTarget(req)

    // One block row per pair. senderId says who blocked whom.
    const block = await BlockList.findOne({ participants: participantKey(userId, targetUserId) })

    if (!block) return res.status(404).json({ message: `User not in blocklist!` })

    // If Logged in user is blocked.
    if (!block.senderId.equals(userId)) return res.status(404).json({ message: `User not found!` })

    await block.deleteOne()
    return res.status(200).json({ message: `User un-blocked successfully!` })
}

module.exports = { sendConnectRequest, ignoreRequest, acceptRequest, rejectRequest, withdrawRequest, removeConnection, blockRequest, unblockRequest }