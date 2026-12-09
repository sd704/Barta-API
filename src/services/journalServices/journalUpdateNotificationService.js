const { notify, notifyJourneyCompleted, notifyAccessChange } = require("../notificationWriteService")
const { retract, retractFollow } = require("../notificationRetractService")
const { dedupKeyFor, runNotification } = require("../notificationHelpers")

// Journal became private: the followers were removed in the transaction. Clean up the rows that no longer apply, then tell each former follower.
const notifyWentPrivate = ({ journalId, authorId, removedFollowerIds, visibilityChange }) => {
    runNotification(async () => {

        // The author's followed and request rows for this journal are deleted.
        await retract({ recipientId: authorId, journalId, type: { $in: ["journey_followed", "follow_request"] } })

        // journey_entry, journey_completed and follow_approved rows about this journal go for everyone, including people who unfollowed earlier.
        // journal_access_changed goes too, so a former follower is left with only the removal notice.
        await retract({ journalId, type: { $in: ["journey_entry", "journey_completed", "follow_approved", "journal_access_changed"] } })

        // Only the people who were active followers get the removal notice. 
        if (removedFollowerIds.length) {
            await notify({
                type: "follow_removed",
                recipientIds: removedFollowerIds,
                actorId: authorId,
                refs: { journalId },
                dedupKey: dedupKeyFor.followRemoved(journalId),
                change: { ...visibilityChange, access: "removed" }
            })
        }
    })
}

// Journal became friends-only: followers and requesters who are not the author's friends were removed in the transaction.
const notifyWentFriendsOnly = ({ journalId, authorId, removedFollowerIds, visibilityChange }) => {
    runNotification(async () => {

        // Each one leaves the author's group rows (journey_followed, follow_request)
        for (const followerId of removedFollowerIds) {
            await retractFollow({ journalId, authorId, followerId })
        }

        // Loses rows related to this journal
        await retract({ recipientId: { $in: removedFollowerIds }, journalId, type: { $in: ["journey_entry", "journey_completed"] } })

        // Follow removed notice
        await notify({
            type: "follow_removed",
            recipientIds: removedFollowerIds,
            actorId: authorId,
            refs: { journalId },
            dedupKey: dedupKeyFor.followRemoved(journalId),
            change: { ...visibilityChange, access: "removed" }
        })
    })
}

// Pending requests that were approved by the visibility change.
const notifyApproved = ({ journalId, authorId, approvedFollowerIds, wentPublic }) => {
    runNotification(async () => {

        // Everyone who was waiting is approved or removed, so the single request row is finished.
        await retract({ recipientId: authorId, dedupKey: dedupKeyFor.followRequest(journalId) })

        await notify({
            type: "follow_approved",
            recipientIds: approvedFollowerIds,
            actorId: authorId,
            refs: { journalId },
            dedupKey: dedupKeyFor.followApproved(journalId)
        })

        // The follow_approved_summary row is for a journal going public.
        if (!wentPublic) return

        await notify({
            type: "follow_approved_summary",
            recipientIds: [authorId],
            refs: { journalId },
            actorCount: approvedFollowerIds.length,
            actors: approvedFollowerIds // Newest requests first. The write keeps only the first few faces, and this row is never changed again.
        })
    })
}

// Everything to send after an update is committed. Each notification runs in the background.
// changes is what applyVisibilityChange returned. visibilityChange is { from, to } when the visibility really changed.
const notifyAfterUpdate = ({ journalId, authorId, becameCompleted, visibilityChange, changes, wentPublic }) => {
    const { removedFollowerIds, approvedFollowerIds, becamePrivate, becameFriendsOnly } = changes

    // Once per journal. Marking it completed again after a pause tells nobody new except followers who never had it.
    if (becameCompleted) {
        runNotification(() => notifyJourneyCompleted({ journalId, authorId }))
    }

    if (becamePrivate) {
        notifyWentPrivate({ journalId, authorId, removedFollowerIds, visibilityChange })
    }

    if (becameFriendsOnly && removedFollowerIds.length) {
        notifyWentFriendsOnly({ journalId, authorId, removedFollowerIds, visibilityChange })
    }

    // Making a Journal subscribed keeps the existing followers. The access changes for un-paid followers, so they are notified. 
    // Paid followers keep their access, so they are not notified. 
    // Subscribed to other visibility may grant access for some followers, so they are notified.
    // Any other change leaves their access the same, so it sends nothing. Removed followers were already handled above.
    if (visibilityChange) {
        runNotification(() => notifyAccessChange({ journalId, authorId, ...visibilityChange }))
    }

    if (approvedFollowerIds.length) {
        notifyApproved({ journalId, authorId, approvedFollowerIds, wentPublic })
    }
}

module.exports = {
    notifyAfterUpdate
}
