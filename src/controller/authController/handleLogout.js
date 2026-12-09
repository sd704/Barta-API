const handleLogout = async (req, res, next) => {
    res.status(200).clearCookie("token").json({ message: `Logout Successful!` })
    // res.status(200).cookie("token", null, { expires: new Date(Date.now()) }).json({ message: `Logout Successful!` })
}

module.exports = { handleLogout }
