const mongoose = require("mongoose")
const { NOTIFICATION_TYPES, NOTIFICATION_ACTORS_SHOWN, NOTIFICATION_TTL_SECONDS, VISIBILITIES } = require("../utils/constant")

const notificationSchema = new mongoose.Schema({
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // Person who will receive this notification.
    type: {
        type: String, required: true,
        enum: {
            values: NOTIFICATION_TYPES,
            message: `Invalid notification type: {VALUE}`
        }
    },

    // The one person who caused the row. Empty for grouped rows: post_likes, journey_followed, follow_request, and follow_approved_summary.
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // The newest 5 people. The full total is actorCount.
    // post_likes, journey_followed, and follow_request refill this from the current rows when someone leaves.
    // follow_approved_summary keeps the faces it was created with. A deleted account is removed from that list and is not replaced.
    actors: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
        default: [],
        validate: {
            validator: (actors) => actors.length <= NOTIFICATION_ACTORS_SHOWN,
            message: `A notification can show ${NOTIFICATION_ACTORS_SHOWN} people`
        }
    },

    // Everyone currently counted on a grouped row, including people who are no longer one of the visible faces.
    // A block keeps the id. An unlike keeps it too, so liking again does not announce that person twice.
    // An unfollow, a withdrawn request, or a deleted account removes the id.
    seenActorIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },

    actorCount: { type: Number, default: 0, min: 0 },
    journalId: { type: mongoose.Schema.Types.ObjectId, ref: "Journal", default: null },
    entryId: { type: mongoose.Schema.Types.ObjectId, ref: "Entry", default: null },
    commentId: { type: mongoose.Schema.Types.ObjectId, ref: "Comment", default: null },
    parentCommentId: { type: mongoose.Schema.Types.ObjectId, ref: "Comment", default: null },

    // Set for every type except follow_approved_summary. The unique index stops a repeat event creating a second row.
    dedupKey: { type: String, maxlength: 200 },

    accepted: { type: Boolean, default: false }, // True when connection request is accepted

    // follow_removed and journal_access_changed use this. The journal's visibility before and after, stored because it can change again later.
    // access: "removed" (no longer a follower), "lost" (still follows, drops to the teaser), "regained" (full access again).
    change: {
        type: new mongoose.Schema({
            from: { type: String, enum: VISIBILITIES, required: true },
            to: { type: String, enum: VISIBILITIES, required: true },
            access: { type: String, enum: ["removed", "lost", "regained"], required: true }
        }, { _id: false }),
        default: null
    },

    // journal_deleted only. The journal is already gone, so the title and the author's name are copied here. Other types leave both empty.
    journalTitle: { type: String, default: null, maxlength: 140 },

    authorName: { type: String, default: null, maxlength: 200 },
    readAt: { type: Date, default: null } // null means unread
}, { timestamps: true })

notificationSchema.index({ recipientId: 1, updatedAt: -1, _id: -1 }) // List, newest first
notificationSchema.index({ recipientId: 1, readAt: 1 }) // Unread count
notificationSchema.index(
    { recipientId: 1, dedupKey: 1 },

    // partialFilterExpression so unique index only apply when certain condition is met. Here check dedupKey exists. 
    // Rows with dedupkey = null are not included in the index, so summary rows can repeat.
    { unique: true, partialFilterExpression: { dedupKey: { $type: "string" } } }
)
notificationSchema.index({ entryId: 1 })
notificationSchema.index({ journalId: 1 })
notificationSchema.index({ commentId: 1 })
notificationSchema.index({ actorId: 1 })
notificationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_SECONDS }) // Drop a row 6 months after its last change

const Notification = mongoose.model("Notification", notificationSchema)
module.exports = { Notification }