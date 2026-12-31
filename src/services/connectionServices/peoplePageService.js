const { User } = require("../../model/user")
const { encodeNameCursor } = require("../../utils/cursorHelper")
const { NAME_COLLATION } = require("../../utils/constant")

// People after the cursor, in name order.
// The cursor holds a name, not a position, so a person who left the list in the meantime does not shift the next page.
const afterCursor = (before) => before ? {
    $or: [
        { fullName: { $gt: before.fullName } },
        { fullName: before.fullName, _id: { $gt: before._id } } // Same name, compare _id
    ]
} : {}

// One page of people sorted by full name, then _id. idQuery is the condition on _id, such as { $in: ids }.
// A deleted account has no user, so it is not in any list.
// Returns { data, nextCursor }. nextCursor is null when there is nothing more to read.
const readPeoplePage = async ({ idQuery, fields, limit, before }) => {
    const people = await User.find({ _id: idQuery, ...afterCursor(before) })
        .select(fields)
        .collation(NAME_COLLATION) // Also applies to the $gt above, so the order and the cursor always agree
        .sort({ fullName: 1, _id: 1 })
        .limit(limit + 1) // One extra shows whether there is another page
        .lean()

    const data = people.slice(0, limit)
    return { data, nextCursor: people.length > limit ? encodeNameCursor(data[data.length - 1]) : null }
}

module.exports = { readPeoplePage }
