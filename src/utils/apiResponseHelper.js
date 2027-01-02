// Shared shape of the cursor lists. nextCursor is null at the end.
// extra: total and other fields. An undefined field is left out, total is only sent with the first page.
const cursorResponse = (message, data, nextCursor, extra = {}) => ({
    message,
    data, // List
    nextCursor,
    ...extra
})

module.exports = { cursorResponse }
