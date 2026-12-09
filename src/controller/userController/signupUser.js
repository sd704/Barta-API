const { User } = require("../../model/user")
const bcrypt = require('bcrypt')

const signupUser = async (req, res, next) => {
    // Body already checked by validateSignup
    const { password, ...profile } = req.validatedBody

    const passwordHash = await bcrypt.hash(password, 10)
    const userObj = { ...profile, password: passwordHash }

    // Creating a new instance of User model
    const user = new User(userObj)
    let savedUser
    try {
        savedUser = await user.save()
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "An account with this email already exists" })
        throw error
    }

    const token = await user.getJWT()
    res.cookie("token", token, {
        httpOnly: true,     // prevents JS access (XSS protection)
        secure: true,       // only over HTTPS
        sameSite: "strict", // CSRF protection
    })
    res.status(201).json({ message: `User data saved successfully`, data: savedUser.filterSafeData() })
}

module.exports = { signupUser }
