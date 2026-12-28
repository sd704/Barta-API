const { User } = require("../../model/user")
const bcrypt = require('bcrypt')
const { randomUUID } = require("crypto")
const { setLoginCookie } = require("../../utils/loginCookieHelper")

// Compared when the email is unknown, so that answer takes as long as a wrong password. Same cost (10) as signup.
const UNKNOWN_USER_HASH = bcrypt.hashSync(randomUUID(), 10)

// Request body already checked by validateLogin
const handleLogin = async (req, res, next) => {
    const { email, password } = req.validatedBody

    const userObj = await User.findOne({ email })
    const isPasswordValid = await bcrypt.compare(password, userObj?.password ?? UNKNOWN_USER_HASH)
    if (!userObj || !isPasswordValid) {
        return res.status(401).json({ message: `Invalid Credentials!` })
    }

    const token = await userObj.getJWT()
    setLoginCookie(res, token)
    res.status(200).json({ message: `Login Successful!`, data: userObj.filterSafeData() })
}

module.exports = { handleLogin }
