const updateUser = async (req, res, next) => {
    // Body already checked by validateProfileUpdate. null in validatedBody means clear.
    const user = req.userObj

    // A field that already has this value is not an update
    const updates = Object.fromEntries(Object.entries(req.validatedBody).filter(([field, value]) =>
        value === null ? (user[field] !== null && user[field] !== undefined) : value !== user[field]
    ))

    // If no update data
    if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: 'No valid fields provided to update' })
    }

    // Mongoose turns undefined into $unset on save
    for (const [field, value] of Object.entries(updates)) {
        user[field] = value === null ? undefined : value
    }

    // Save user object
    const updatedUserData = await user.save()
    const { data, updatedFields } = updatedUserData.filterUpdates(updates)
    res.status(200).json({ message: `User data updated successfully`, data, updatedFields })
}

module.exports = { updateUser }
