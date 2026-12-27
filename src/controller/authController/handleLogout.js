const { closeLoginSockets } = require("../../realtime/emitter")

const handleLogout = async (req, res, next) => {
    const { token } = req.cookies

    res.status(200).clearCookie("token").json({ message: `Logout Successful!` })
    closeLoginSockets(token)
    // res.status(200).cookie("token", null, { expires: new Date(Date.now()) }).json({ message: `Logout Successful!` })
}

module.exports = { handleLogout }
