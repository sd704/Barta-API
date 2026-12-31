const mongoose = require("mongoose")
const { normalizeId } = require("../validation/objectIdValidation")

// The cursor is the updatedAt and _id of the last row on the previous page, as base64url "iso|id".
// We encode the cursor so it can be send in URL query.
// Buffer.from() accepts a string, and converts it to bytes. Then we convert the bytes to base64url string.
// toString() drops the milliseconds, but toISOString() includes them. So we use toISOString().
// base64url is URL-safe, unlike base64. It uses "-" and "_" instead of "+" and "/". It also drops the "=" padding.
const encodeCursor = (row) => Buffer.from(`${row.updatedAt.toISOString()}|${row._id}`).toString("base64url")

// Reverse of encodeCursor. Throws an Error for anything that is not a cursor we made.
const decodeCursor = (value) => {
    if (typeof value !== "string" || !value) throw new Error("Invalid cursor")

    const [iso, rawId, extra] = Buffer.from(value, "base64url").toString("utf8").split("|")
    const updatedAt = new Date(iso)
    const id = normalizeId(rawId)
    if (extra !== undefined || !id || Number.isNaN(updatedAt.getTime())) throw new Error("Invalid cursor")

    return { updatedAt, _id: new mongoose.Types.ObjectId(id) }
}

// Same idea for lists sorted by name: base64url "id|fullName". The id comes first, because a name can contain "|".
const encodeNameCursor = (user) => Buffer.from(`${user._id}|${user.fullName}`).toString("base64url")

// Reverse of encodeNameCursor. Throws an Error for anything that is not a cursor we made.
const decodeNameCursor = (value) => {
    if (typeof value !== "string" || !value) throw new Error("Invalid cursor")

    const text = Buffer.from(value, "base64url").toString("utf8")
    const split = text.indexOf("|")
    const id = split === -1 ? null : normalizeId(text.slice(0, split))
    if (!id) throw new Error("Invalid cursor")

    return { fullName: text.slice(split + 1), _id: new mongoose.Types.ObjectId(id) }
}

module.exports = {
    encodeCursor,
    decodeCursor,
    encodeNameCursor,
    decodeNameCursor
}
