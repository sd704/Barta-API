const { User } = require("../../model/user")
const bcrypt = require('bcrypt')

// Request body already checked by validateLogin
const handleLogin = async (req, res, next) => {
    const { email, password } = req.validatedBody

    const userObj = await User.findOne({ email })
    if (!userObj) {
        return res.status(401).json({ message: `Invalid Credentials!` })
    }

    const isPasswordValid = await bcrypt.compare(password, userObj.password)
    if (!isPasswordValid) {
        return res.status(401).json({ message: `Invalid Credentials!` })
    }

    const token = await userObj.getJWT()
    res.cookie("token", token, {
        httpOnly: true,     // prevents JS access (XSS protection)
        secure: true,       // only over HTTPS
        sameSite: "strict", // CSRF protection
    })
    res.status(200).json({ message: `Login Successful!`, data: userObj.filterSafeData() })
}

module.exports = { handleLogin }
