const { resolveText, resolveValue } = require("./values")

// Fills the placeholders of one request (a step, a request of a parallel step, or a request action of a socket step).
const resolveRequest = (request, saved) => ({
    as: request.as,
    method: request.method,
    path: resolveText(request.path, saved),
    body: request.body === undefined ? undefined : resolveValue(request.body, saved),
    rawBody: request.rawBody === undefined ? undefined : resolveText(request.rawBody, saved),
    headers: request.headers,
    cookie: request.cookie === undefined ? undefined : resolveText(request.cookie, saved),
})

module.exports = { resolveRequest }
