const mongoose = require("mongoose")

const asId = (value) => {
    if (value == null) return null
    const id = value.toString().toLowerCase()
    return mongoose.Types.ObjectId.isValid(id) ? id : null
}

const asObjectId = (value) => {
    const id = asId(value)
    return id ? new mongoose.Types.ObjectId(id) : null
}

const uniqueIds = (values) => [
    ...new Set((Array.isArray(values) ? values : []) // Unique cuz Set
        .map(asId) // Clean ID
        .filter(Boolean)) // Not Null
]

// Use these so every route builds the same key.
const key = (prefix, ...ids) => {
    const parts = ids.map(asId)
    return parts.every(Boolean) ? `${prefix}:${parts.join(":")}` : null
}

// De-duplicate Key to identify every Notification event uniquely, unique per user (recepient)
// key is created using the event name and relevant ids
const dedupKeyFor = {
    connectionRequest: (senderId) => key("conn_req", senderId),
    connectionAccepted: (accepterId) => key("conn_acc", accepterId),
    journeyFollowed: (journalId) => key("follow", journalId),
    followRequest: (journalId) => key("follow_req", journalId),
    followApproved: (journalId) => key("follow_ok", journalId),
    followRemoved: (journalId) => key("follow_removed", journalId),
    journalAccessChanged: (journalId) => key("access", journalId),
    journalDeleted: (journalId) => key("deleted", journalId),
    journalCreated: (journalId) => key("journal_new", journalId),
    journeyEntry: (entryId) => key("entry", entryId),
    journeyCompleted: (journalId) => key("completed", journalId),
    postLikes: (entryId) => key("likes", entryId),
    comment: (commentId) => key("comment", commentId)

    // follow_approved_summary does not get a key, because the row can repeat per journal 
    // when bulk users get approved everytime journal goes 'selected' to 'public'
}

// Reference related fields converted to object ID
const refFields = (refs) => ({
    journalId: asObjectId(refs.journalId),
    entryId: asObjectId(refs.entryId),
    commentId: asObjectId(refs.commentId),
    parentCommentId: asObjectId(refs.parentCommentId)
})

// Limit strings to required length
const clip = (text, max) => {
    if (typeof text !== "string") return ""
    const value = text.trim()
    return value.length <= max ? value : value.slice(0, max).trimEnd()
}

// Removes one person from an array field, inside an update pipeline.
const withoutPerson = (field, personId) => ({

    // Filter out a user from an array (field)
    $filter: {
        input: { $ifNull: [field, []] }, // if field is null, use an empty array
        as: "person", // Lets call each ID in array as 'person'
        cond: { $ne: ["$$person", personId] } // existing (in DB) person should not match the given personId
    }
})

// Runs a task in background. A notification failure is logged and never reaches the request that caused it.
// Controllers call this after the response, or after the transaction commits.
const runNotification = (task) => {

    // We resolve the Promise then start the task on next tick so that the controller that called this does not have to wait for the task to complete.
    // We want the (async) task to run in background and not fail the controller.
    Promise.resolve()
        .then(task)
        .catch(err => console.error("NOTIFICATION_ERROR", err))
}

module.exports = {
    asId,
    asObjectId,
    uniqueIds,
    dedupKeyFor,
    refFields,
    clip,
    withoutPerson,
    runNotification
}