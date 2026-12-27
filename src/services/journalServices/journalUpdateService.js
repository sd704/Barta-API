const { Journal } = require("../../model/journal")
const { commentsAllowedForVisibility } = require("../../policy/journalRules")
const { httpError } = require("../../utils/httpErrorHelper")
const { runInTransaction } = require("../../utils/transactionHelper")
const { applyChapterList } = require("./chapterListService")
const { NO_FOLLOWER_CHANGES, applyVisibilityChange } = require("./visibilityChangeService")

// Applies a validated PATCH body to the journal in one transaction.
// A visibility change rewrites entries that the new journal visibility does not allow.
// "chapters" adds, renames and reorders chapters in the same save. Deleting a chapter stays on its own route.
// Returns the saved journal and what the caller needs for the notifications after commit.
const applyJournalUpdate = async ({ journalId, authorId, body }) => {

    // Save during the transaction for notifying after commit.
    let changes = NO_FOLLOWER_CHANGES // Followers removed or approved, from the visibility change
    let becameCompleted = false
    let visibilityChange = null // { from, to } when the visibility really changed

    const journal = await runInTransaction(async session => {

        // We reset these so in case a transaction retry happens, fresh data is used.
        changes = NO_FOLLOWER_CHANGES
        visibilityChange = null

        const journal = await Journal.findOne({ _id: journalId, authorId }).session(session)
        if (!journal) throw httpError(404, "Journal does not exist")

        becameCompleted = (body.status === "completed") && (journal.status !== "completed")

        // Need to show followers if access changed because of visibility change.
        if (body.visibility && body.visibility !== journal.visibility) {
            visibilityChange = { from: journal.visibility, to: body.visibility }
        }

        const { chapters, ...updates } = body // The chapter list is applied separately

        const nextVisibility = updates.visibility || journal.visibility
        const commentsAllowed = commentsAllowedForVisibility(nextVisibility, updates.commentsAllowed)

        // For 'private' Journal, commentsAllowed=false, including a journal that was already private.
        if (commentsAllowed === undefined) {
            delete updates.commentsAllowed
        } else {
            updates.commentsAllowed = commentsAllowed
        }

        if (visibilityChange) {
            changes = await applyVisibilityChange(journal, visibilityChange.to, session)
        }

        Object.assign(journal, updates) // Copy only the fields the client sent

        if (nextVisibility === "private") {
            journal.aiSummary = "" // A private journal keeps no summary
        }

        if (chapters) {
            applyChapterList(journal, chapters) // A bad list aborts the transaction, including the entry rewrite above.
        }

        return journal.save({ session }) // Returns the saved document, which is sent back to the client.
    })

    return { journal, becameCompleted, visibilityChange, changes }
}

module.exports = { applyJournalUpdate }
