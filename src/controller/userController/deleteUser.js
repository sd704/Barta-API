const { deleteAccountData } = require("../../services/userServices/accountCleanupService")
const { runInTransaction } = require("../../utils/transactionHelper")
const { retractAccount } = require("../../services/notificationRetractService")
const { runNotification } = require("../../services/notificationHelpers")
const { closeAccountSockets } = require("../../realtime/emitter")

// Deletes the account and everything tied to it in one transaction. Comments and Chats stay.
const deleteUser = async (req, res, next) => {
    const deletedUser = req.userObj.filterSafeData()
    const userId = req.userObj._id

    const { journalIds } = await runInTransaction(async session => {
        const cleanup = await deleteAccountData(userId, session)
        await req.userObj.deleteOne({ session })
        return cleanup
    })

    // Delete this user's notifications and notifications in other people's feeds related to this user or this user's journals.
    runNotification(() => retractAccount(userId, journalIds))

    res.status(200).clearCookie("token").json({ message: `User deleted successfully`, data: deletedUser })
    closeAccountSockets(userId)
    // res.status(200).cookie("token", null, { expires: new Date(Date.now()) }).json({ message: `User deleted successfully`, data: deletedUser })
}

module.exports = { deleteUser }
