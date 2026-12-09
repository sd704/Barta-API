const { Notification } = require("../../model/notification")
const { NOTIFICATION_FILTERS } = require("../../utils/constant")

// For GET "/api/notifications/counts". Get total and unread count  
const getNotificationCounts = async (req, res) => {
    const recipientId = req.userObj._id

    // Output: [{ _id: type, total, unread }]. A type with no rows has no entry and counts as 0.
    const byType = await Notification.aggregate([
        { $match: { recipientId } },
        {
            $group: {
                _id: "$type", // Group by type
                total: { $sum: 1 }, // Total count of notifications of this type
                unread: { $sum: { $cond: [{ $eq: ["$readAt", null] }, 1, 0] } } // Add '1' when readAt is null, else add '0'
            }
        }
    ])

    // Calculate total and unread for given 'types' array
    const sum = (types) => byType.reduce((acc, row) => {
        if (types && !types.includes(row._id)) return acc
        return { total: acc.total + row.total, unread: acc.unread + row.unread }
    }, { total: 0, unread: 0 })

    const all = sum(null) // null would skip if(types) check, so returns sum of all types
    const counts = {
        all,
        unread: { total: all.unread, unread: all.unread },
        ...Object.fromEntries( // fromEntries() converts an array of [key, value] pairs into an object.
            Object.entries(NOTIFICATION_FILTERS) // Convert object to array of [key, value] pairs, so we can map() over it.
                .map(([name, types]) => [name, sum(types)]) // Get total and unread for each filter type. Each type can have multiple notification types. 
        )
    }

    res.status(200).json({ message: "Notification counts", data: { unreadCount: all.unread, counts } })
}

module.exports = { getNotificationCounts }
