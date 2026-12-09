const { normalizeId } = require("../validation/objectIdValidation")

const ID_LABELS = { jid: "Journal ID", eid: "Entry ID", cid: "Chapter ID", uid: "User ID", commentId: "Comment ID", nid: "Notification ID" }

// We can pass any no. of IDs to this function
// To be used as a middleware, so (req, res, next)
// A valid id is rewritten to lowercase in req.params, so everything after this sees one form of the id.
const validateIds = (...idList) => {
    return (req, res, next) => {
        for (const id of idList) {
            const normalized = normalizeId(req.params[id])

            // Reject request if any ID fails
            if (!normalized) return res.status(400).json({ message: `Invalid ${ID_LABELS[id] || id}` })
            req.params[id] = normalized
        }
        next()
    }
}

module.exports = { validateIds }
