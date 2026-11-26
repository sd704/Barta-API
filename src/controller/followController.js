const { Journal } = require("../model/journal")
const { Follow } = require("../model/follow")
const { User } = require("../model/user")
const { Subscription } = require("../model/subscription")
const { httpError } = require("../utils/httpError")
const { runInTransaction } = require("../utils/transaction")
const { paginatedResponse } = require("../utils/apiResponse")
const { PUBLIC_PROFILE_FIELDS } = require("../utils/constant")
const { displayName } = require("../utils/publicProfile")
const { loadRelationships, blockedUserIds } = require("../services/journalReaderContext")
const { incrementFollowerCount, decrementFollowerCount } = require("../services/followCounter")
const { journalDiscoveryError } = require("../policy/journalAccessPolicy")
const { notify, addFollowGroupNotification } = require("../services/notificationWriteService")
const { retractFollow, removeFromFollowGroup } = require("../services/notificationRetractService")
const { dedupKeyFor, runNotification } = require("../services/notificationHelpers")

// For POST "/api/journals/:jid/follow"
const followJournal = async (req, res) => {
    const followerId = req.userObj._id
    const journalId = req.journal._id

    let result

    try {
        result = await runInTransaction(async session => {
            const journal = await Journal.findById(journalId).session(session)
            if (!journal) throw httpError(404, "Journal does not exist")

            const relationships = await loadRelationships(followerId, [journal.authorId], session)
            const discoveryError = journalDiscoveryError(journal, followerId, relationships) // Checks if Journal Author made this request
            if (discoveryError) throw httpError(discoveryError.statusCode, discoveryError.message)

            if (journal.visibility === "subscribed") {
                const paid = await Subscription.exists({ subscriberId: followerId, authorId: journal.authorId }).session(session)
                if (!paid) throw httpError(403, `Subscribe to this author to follow '${journal.title}'`)
            }

            // Only public, friends and paid+subscribed journals are followed instantly, everything else needs author's approval
            const status = ["public", "friends", "subscribed"].includes(journal.visibility) ? "active" : "pending"

            await Follow.create([{ followerId, journalId, status }], { session })

            if (status === "active") {
                await incrementFollowerCount(journalId, session)
            }

            return { status, title: journal.title, authorId: journal.authorId } // Required for notification and http response
        })
    } catch (error) {

        // 11000 is for Duplicate unique key in Mongo DB
        if (error.code === 11000) {
            const existing = await Follow.findOne({ followerId, journalId }).lean()
            const title = req.journal.title

            if (existing?.status === "pending") {
                return res.status(409).json({
                    message: `Your request to follow '${title}' is already awaiting approval`,
                    data: { journalId, status: "pending", statusLabel: "Pending approval" }
                })
            }

            return res.status(409).json({
                message: `You are already following '${title}'`,
                data: { journalId, status: "active", statusLabel: "Following" }
            })
        }

        throw error
    }

    const message = result.status === "active"
        ? `You are now following '${result.title}'`
        : `Your request to follow '${result.title}' is awaiting the author's approval`

    // Notify the journal author that someone followed or requested to follow their journal.
    // Public, friends, and subscribed journals share one followed row. Anything else shares one request row.
    runNotification(() => addFollowGroupNotification({
        type: result.status === "active" ? "journey_followed" : "follow_request",
        recipientId: result.authorId,
        actorId: followerId,
        journalId
    }))

    res.status(201).json({
        message,
        data: {
            journalId,
            status: result.status,
            statusLabel: result.status === "pending" ? "Pending approval" : "Following"
        }
    })
}

// For DELETE "/api/journals/:jid/follow"
const unfollowJournal = async (req, res) => {
    const followerId = req.userObj._id
    const journalId = req.journal._id

    const result = await runInTransaction(async session => {
        const journal = await Journal.findById(journalId).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")
        if (journal.authorId.equals(followerId)) throw httpError(403, "You cannot unfollow your own journal")

        const deleted = await Follow.findOneAndDelete({ followerId, journalId }, { session })
        if (!deleted) throw httpError(404, "You are not following this journal")

        if (deleted.status === "active") {
            await decrementFollowerCount(journalId, session)
        }

        const relationships = await loadRelationships(followerId, [journal.authorId], session)
        const revealTitle = !journalDiscoveryError(journal, followerId, relationships)

        return { revealTitle, title: journal.title, previousStatus: deleted.status, authorId: journal.authorId }
    })

    // Remove the follower from the author's follow group, and retract any notification that was sent to the author.
    runNotification(() => retractFollow({ journalId, authorId: result.authorId, followerId }))

    const target = result.revealTitle ? ` '${result.title}'` : ""
    const message = (result.previousStatus === "pending")
        ? `Your follow request${target} has been withdrawn`
        : `You unfollowed${target || " the journal"}`
    res.status(200).json({ message })
}

// For GET "/api/journals/:jid/followers"
const getFollowers = async (req, res) => {
    const journal = req.journal

    if (req.journalAccess.mode !== "full") {
        return res.status(200).json({
            message: `Follower profiles for '${journal.title}' are available after access is approved`,
            data: { followerCount: journal.followerCount, followers: null }
        })
    }

    if (!req.journalAccess.isAuthor && req.query.status === "pending") {
        return res.status(403).json({ message: "Only the journal author can review pending follow requests" })
    }

    const { page, limit, skip } = req.pagination

    // Follows are kept when a block is created, so the list hides anyone blocked with the viewer, in either direction.
    // followerCount is the stored number of active follows and still includes them.
    const hiddenIds = await blockedUserIds(req.userObj._id)

    const query = {
        journalId: journal._id,
        status: req.journalAccess.isAuthor ? (req.query.status || { $in: ["pending", "active"] }) : "active",
        followerId: { $nin: hiddenIds }
    }

    const [follows, total, pendingCount] = await Promise.all([
        Follow.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("followerId", PUBLIC_PROFILE_FIELDS).lean(),
        Follow.countDocuments(query),
        req.journalAccess.isAuthor
            ? Follow.countDocuments({ journalId: journal._id, status: "pending", followerId: { $nin: hiddenIds } })
            : Promise.resolve(undefined)
    ])

    const data = follows
        .filter(follow => follow.followerId)
        .map(follow => ({ user: follow.followerId, status: follow.status, followedAt: follow.createdAt }))

    res.status(200).json(paginatedResponse(
        `Followers of '${journal.title}'`,
        data,
        total,
        page,
        limit,
        {
            followerCount: journal.followerCount,
            ...(req.journalAccess.isAuthor ? { pendingCount } : {})
        }
    ))
}

// PATCH /api/journals/:jid/followers/:uid. Author only.
// status active approves a pending follow. status rejected deletes a pending or active follow.
const reviewFollower = async (req, res) => {
    const journalId = req.journal._id
    const followerId = req.params.uid
    const decision = req.validatedBody.status

    if (req.userObj._id.equals(followerId)) {
        return res.status(400).json({ message: "You cannot review your own follow request" })
    }

    // Block doesn't affect this review.

    const result = await runInTransaction(async session => {
        const journal = await Journal.findOne({ _id: journalId, authorId: req.userObj._id }).session(session)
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

    const authorId = req.userObj._id
    runNotification(async () => {
        if (result.action === "approved") {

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
    })

    const messages = {
        approved: `${result.name} can now follow '${result.title}'`,
        rejected: `The follow request from ${result.name} was rejected`,
        removed: `${result.name} was removed from the followers of '${result.title}'`
    }

    res.status(200).json({ message: messages[result.action] })
}

module.exports = {
    followJournal,
    unfollowJournal,
    getFollowers,
    reviewFollower
}