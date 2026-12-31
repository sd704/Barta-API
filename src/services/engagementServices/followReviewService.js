const { Journal } = require("../../model/journal")
const { Follow } = require("../../model/follow")
const { User } = require("../../model/user")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { PUBLIC_PROFILE_FIELDS } = require("../../utils/constant")
const { displayName } = require("../../utils/publicProfileHelper")
const { incrementFollowerCount, decrementFollowerCount } = require("../followCounterHelper")
const { approvePendingFollows } = require("../pendingFollowHelper")
const { notify } = require("../notificationWriteService")
const { retractFollow, removeFromFollowGroup, removeManyFromFollowGroup } = require("../notificationRetractService")
const { dedupKeyFor } = require("../notificationHelpers")

// The author's decision on one follower. Block doesn't affect this review.
// decision "active" approves a pending follow. Anything else deletes a pending or active follow.
// Returns { action: "approved" | "removed" | "rejected", name, title }.
const reviewFollowRequest = async ({ journalId, authorId, followerId, decision }) => {
    return runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: journalId, authorId }).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")

        // Approve Follower
        if (decision === "active") {
            const follower = await User.findById(followerId).select(PUBLIC_PROFILE_FIELDS).session(session)
            if (!follower) throw httpError(404, "This user no longer exists")

            const updated = await Follow.findOneAndUpdate(
                { journalId, followerId, status: "pending" },
                { $set: { status: "active" } },
                { returnDocument: "after", runValidators: true, session }
            )

            // Update Failed
            if (!updated) {
                // Find out why it did not match: already active, or missing.
                const existing = await Follow.findOne({ journalId, followerId }).session(session)
                if (existing?.status === "active") {
                    throw httpError(409, `${displayName(follower)} is already an approved follower`)
                }
                throw httpError(404, "No follow request exists for this user")
            }

            await incrementFollowerCount(journalId, session) // Count the newly approved follower +1
            return { action: "approved", name: displayName(follower), title: journal.title }
        }

        // "rejected" is not stored. It deletes the row, whether it was pending or active.
        const deleted = await Follow.findOneAndDelete({ journalId, followerId }, { session }).populate("followerId", PUBLIC_PROFILE_FIELDS)

        if (!deleted) throw httpError(404, "No follow request exists for this user")

        if (deleted.status === "active") {
            await decrementFollowerCount(journalId, session)
        }

        return {
            action: deleted.status === "active" ? "removed" : "rejected", // Removing an approved follower is different from declining a request.
            name: displayName(deleted.followerId),
            title: journal.title
        }
    })
}

// After commit. action is what reviewFollowRequest returned.
const notifyFollowReview = async ({ journalId, authorId, followerId, action }) => {
    if (action === "approved") {

        // The author just approved this person, so the request row loses them and stays where it is.
        await removeFromFollowGroup({ journalId, authorId, followerId, type: "follow_request" })
        await notify({
            type: "follow_approved",
            recipientIds: [followerId],
            actorId: authorId,
            refs: { journalId },
            dedupKey: dedupKeyFor.followApproved(journalId)
        })
        return
    }

    // Rejected or removed. The follower is not told.
    await retractFollow({ journalId, authorId, followerId })
}

// The author approves everyone who is waiting. Returns their ids, newest request first. Empty when nobody is waiting.
const approveAllRequests = async ({ journalId, authorId }) => {
    return runInTransaction(async session => {
        const journal = await Journal.exists({ _id: journalId, authorId }).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")

        const followerIds = await approvePendingFollows(journalId, session)
        await incrementFollowerCount(journalId, session, followerIds.length)
        return followerIds
    })
}

// After commit. followerIds is what approveAllRequests returned.
const notifyAllApproved = async ({ journalId, authorId, followerIds }) => {

    // Only these people leave the request row. Someone who asked a moment later stays in it.
    await removeManyFromFollowGroup({ journalId, authorId, followerIds, type: "follow_request" })
    await notify({
        type: "follow_approved",
        recipientIds: followerIds,
        actorId: authorId,
        refs: { journalId },
        dedupKey: dedupKeyFor.followApproved(journalId)
    })
}

module.exports = {
    reviewFollowRequest,
    notifyFollowReview,
    approveAllRequests,
    notifyAllApproved
}
