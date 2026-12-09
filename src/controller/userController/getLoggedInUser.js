const getLoggedInUser = async (req, res, next) => {
    res.status(200).json({ message: `Loggedin user data`, data: req.userObj.filterSafeData() })
}

module.exports = { getLoggedInUser }
