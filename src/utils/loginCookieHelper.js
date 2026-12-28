const { LOGIN_LIFE_SECONDS } = require("./constant")

// Used by login and signup. The cookie lives as long as the token inside it.
const setLoginCookie = (res, token) => {
    res.cookie("token", token, {
        httpOnly: true,     // prevents JS access (XSS protection)
        secure: true,       // only over HTTPS
        sameSite: "strict", // CSRF protection
        maxAge: LOGIN_LIFE_SECONDS * 1000 // Without it the browser drops the cookie when it closes
    })
}

module.exports = { setLoginCookie }
