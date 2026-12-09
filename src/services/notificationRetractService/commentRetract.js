const { asObjectId } = require("../notificationHelpers")
const { retract } = require("../notificationDeliveryService")

// A deleted or hidden comment. Rows about it, and about replies under it, go.
// A deleted top-level comment takes its replies with it. A hidden one hides them from readers.
const retractComment = (comment) => {

    const filter = comment.parentId ?
        { commentId: asObjectId(comment._id) } : // Has a parentId, so this is a regular comment
        {
            $or: [
                { commentId: asObjectId(comment._id) },
                { parentCommentId: asObjectId(comment._id) }
            ]
        }

    return retract(filter)
}

module.exports = {
    retractComment
}
