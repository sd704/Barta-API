// The API is started by you (npm run dev). Set API_URL to test an API somewhere else.
const BASE_URL = process.env.API_URL || "http://localhost:7000"
const LOGGED_OUT = "Logged out"

// Login token per role, for example "Alice" -> the value of her token cookie
const tokens = new Map()

const readToken = (setCookies) => {
    const header = setCookies.find(line => line.startsWith("token="))
    if (!header) return undefined
    return header.slice("token=".length).split(";")[0]
}

// Save the token cookie from a response. An empty value means the server cleared it (logout).
const storeToken = (role, setCookies) => {
    const value = readToken(setCookies)
    if (value === undefined) return

    if (value) tokens.set(role, value)
    else tokens.delete(role)
}

const getToken = (role) => tokens.get(role)

// The Cookie header for a role. "Logged out" sends none. A role that has no token yet sends none too.
const cookieFor = (role) => {
    const token = role !== LOGGED_OUT ? tokens.get(role) : undefined
    return token ? `token=${token}` : undefined
}

// Sends one request as a role.
//   cookie:  a Cookie header to send instead of the role's own (for a bad or an old token)
//   headers: extra headers
//   rawBody: a string sent as it is, for a body that is not valid JSON
const send = async ({ as, method, path, body, rawBody, headers = {}, cookie }) => {
    const requestHeaders = { ...headers }

    const cookieHeader = cookie ?? cookieFor(as)
    if (cookieHeader) requestHeaders.Cookie = cookieHeader

    let payload
    if (rawBody !== undefined) {
        requestHeaders["Content-Type"] = requestHeaders["Content-Type"] || "application/json"
        payload = rawBody
    } else if (body !== undefined) {
        requestHeaders["Content-Type"] = "application/json"
        payload = JSON.stringify(body)
    }

    const response = await fetch(BASE_URL + path, { method, headers: requestHeaders, body: payload })
    const text = await response.text()

    let parsed = null
    if (text) {
        try { parsed = JSON.parse(text) } catch { parsed = text }
    }

    return { status: response.status, body: parsed, setCookies: response.headers.getSetCookie() }
}

module.exports = { BASE_URL, LOGGED_OUT, send, storeToken, getToken, cookieFor, readToken }
