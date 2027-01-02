const mongoose = require("mongoose")
const { normalizeId } = require("../validation/objectIdValidation")

// Cursor pagination for any sorted list. A sort is a list of [field, direction, type] keys ending with _id.
// The cursor holds the sort's name and the key values of the last row, so the next page starts right after that row,
// also when rows were added or removed since.
// type: "date", "number", "string", "boolean" or "id". Only a date may be missing.
const keyset = (name, keys, collation) => ({ name, keys, collation })

const sortOf = ({ keys }) => Object.fromEntries(keys.map(([field, direction]) => [field, direction]))

const readPath = (row, path) => path.split(".").reduce((value, part) => value?.[part], row)

// base64url JSON, so it can be sent in a URL. JSON turns dates and ids into strings.
const encodeKeyset = ({ name, keys }, row) =>
    Buffer.from(JSON.stringify([name, ...keys.map(([field]) => readPath(row, field) ?? null)])).toString("base64url")

// Each gives the value for the query, or undefined when the cursor does not hold such a value
const PARSERS = {
    date: value => value === null ? null : typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value) : undefined,
    number: value => Number.isFinite(value) ? value : undefined,
    string: value => typeof value === "string" ? value : undefined,
    boolean: value => typeof value === "boolean" ? value : undefined,
    id: value => {
        const id = typeof value === "string" ? normalizeId(value) : null
        return id ? new mongoose.Types.ObjectId(id) : undefined
    }
}

// Reverse of encodeKeyset. Throws for anything that is not a cursor of this sort.
const decodeKeyset = ({ name, keys }, cursor) => {
    let parts
    try {
        parts = JSON.parse(Buffer.from(String(cursor), "base64url").toString("utf8"))
    } catch {
        throw new Error("Invalid cursor")
    }

    if (!Array.isArray(parts) || parts.length !== keys.length + 1 || parts[0] !== name) throw new Error("Invalid cursor")

    const values = keys.map(([, , type], i) => PARSERS[type](parts[i + 1]))
    if (values.includes(undefined)) throw new Error("Invalid cursor")
    return values
}

// The condition "comes after these values". A missing date sorts below every date, and the query has to say so.
const after = ({ keys }, values) => {
    const branches = []

    keys.forEach(([field, direction], i) => {
        const value = values[i]
        let beyond = null

        if (value === null) beyond = direction === 1 ? { [field]: { $ne: null } } : null // Nothing is below a missing value
        else if (direction === 1) beyond = { [field]: { $gt: value } }
        else beyond = { $or: [{ [field]: { $lt: value } }, { [field]: null }] }

        // All keys before this one are equal
        if (beyond) branches.push({ $and: [...keys.slice(0, i).map(([earlier], j) => ({ [earlier]: values[j] })), beyond] })
    })

    return { $or: branches }
}

// rows holds up to limit + 1 items. The extra one only says that there is another page.
const toPage = (rows, spec, limit) => {
    const data = rows.slice(0, limit)
    return { data, nextCursor: rows.length > limit ? encodeKeyset(spec, data.at(-1)) : null }
}

// One page of a find. cursor: the decoded values, or null for the first page.
const readKeysetPage = async ({ model, filter, spec, cursor, limit, select, populate }) => {
    const query = model.find(cursor ? { $and: [filter, after(spec, cursor)] } : filter).sort(sortOf(spec)).limit(limit + 1)
    if (select) query.select(select)
    if (populate) query.populate(populate)
    if (spec.collation) query.collation(spec.collation) // Applies to the cursor condition too, so both agree on the order

    return toPage(await query.lean(), spec, limit)
}

// The same steps for an aggregation
const pageStages = (spec, cursor, limit) => [
    ...(cursor ? [{ $match: after(spec, cursor) }] : []),
    { $sort: sortOf(spec) },
    { $limit: limit + 1 }
]

module.exports = {
    keyset,
    encodeKeyset,
    decodeKeyset,
    toPage,
    readKeysetPage,
    pageStages
}
