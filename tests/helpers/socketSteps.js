const { BASE_URL, cookieFor, send, storeToken } = require("./apiClient")
const { resolveText, resolveValue } = require("./values")
const { resolveRequest } = require("./requestHelper")
const { checkExpectations, saveValues, itemMatches } = require("./assertions")

// Socket.IO steps. The clients stay open between steps, so a later step can use the same "alice".
// Needs the package socket.io-client (npm install --save-dev socket.io-client).

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

const EVENT_WAIT_MS = 4000 // How long a wanted event may take
const QUIET_MS = 700       // How long to watch for an event that must NOT come
const AFTER_EMIT_MS = 100  // A short pause after each emit, so two emits are handled in order

let ioClient
const loadClient = () => {
    if (!ioClient) {
        try {
            ioClient = require("socket.io-client").io
        } catch {
            throw new Error("The socket steps need socket.io-client. Run: npm install --save-dev socket.io-client")
        }
    }
    return ioClient
}

// name -> { socket, events: [{ seq, event, data }] }
const clients = new Map()
let sequence = 0

const connectClient = (name, cookie) => {
    const io = loadClient()

    return new Promise((resolve) => {
        const socket = io(BASE_URL, {
            transports: ["websocket"],
            forceNew: true,
            reconnection: false,
            extraHeaders: cookie ? { cookie } : {},
        })
        const client = { socket, events: [] }

        socket.onAny((event, data) => client.events.push({ seq: ++sequence, event, data: JSON.parse(JSON.stringify(data ?? null)) }))
        // Recorded like an event, so a step can expect the server to close a client
        socket.on("disconnect", (reason) => client.events.push({ seq: ++sequence, event: "disconnect", data: { reason } }))
        socket.on("connect", () => resolve({ client, error: null }))
        socket.on("connect_error", (err) => { socket.close(); resolve({ client, error: err.message }) })
    })
}

const getClient = (name) => {
    const client = clients.get(name)
    if (!client) throw new Error(`Socket client "${name}" is not connected. Add a connect action for it first.`)
    return client
}

const closeClient = (name) => {
    const client = clients.get(name)
    if (client) {
        client.socket.close()
        clients.delete(name)
    }
}

const closeAllSockets = () => {
    for (const name of [...clients.keys()]) closeClient(name)
}

// The events a client received since the step started, optionally only those that match a filter.
const eventsSince = (client, startSeq, eventName, filter, saved) => {
    return client.events.filter(item => {
        if (item.seq <= startSeq || item.event !== eventName) return false
        return !filter || itemMatches(item.data, filter, saved)
    })
}

// Runs one socket step: its actions, then the events it expects.
//   socket.actions: connect, emit, disconnect, wait
//   socket.expect:  { client, event, match?, none?, ...checks on the event data, save? }
// Returns what happened, for the results file.
const runSocketStep = async (spec, saved) => {
    const startSeq = sequence
    const log = { actions: [], received: [] }

    for (const action of spec.actions ?? []) {
        if (action.connect) {
            const cookie = action.cookie !== undefined ? resolveText(action.cookie, saved) : cookieFor(action.as)
            if (action.as && action.as !== "Logged out" && action.cookie === undefined && !cookie) {
                throw new Error(`${action.as} has no login token. Log ${action.as} in first.`)
            }
            closeClient(action.connect)

            const { client, error } = await connectClient(action.connect, cookie)
            log.actions.push({ connect: action.connect, as: action.as, error })

            if (action.expectRefused !== undefined) {
                if (error !== action.expectRefused) throw new Error(`${action.connect}: expected the connection to be refused with ${action.expectRefused}, got ${error ? error : "a connection"}`)
            } else if (error) {
                throw new Error(`${action.connect}: the connection was refused with ${error}`)
            } else {
                closeClient(action.connect) // A socket already open under this name would stay open, and Jest could not exit
                clients.set(action.connect, client)
            }
        } else if (action.emit) {
            const client = getClient(action.emit)
            const data = action.data === undefined ? undefined : resolveValue(action.data, saved)
            log.actions.push({ emit: action.emit, event: action.event, data })
            if (data === undefined) client.socket.emit(action.event)
            else client.socket.emit(action.event, data)
            await sleep(action.waitMs ?? AFTER_EMIT_MS)
        } else if (action.request) {
            // A normal request in the middle of a socket step, so the events it causes are seen by the clients.
            const request = resolveRequest(action.request, saved)
            const response = await send(request)
            log.actions.push({ request: `${request.method} ${request.path}`, as: request.as, status: response.status, body: response.body })

            if (action.request.storeCookieAs) storeToken(action.request.storeCookieAs, response.setCookies)
            checkExpectations(response, action.request.expect ?? {}, saved)
            saveValues(response.body, action.request.save, saved)
            if (action.waitMs) await sleep(action.waitMs)
        } else if (action.disconnect) {
            log.actions.push({ disconnect: action.disconnect })
            closeClient(action.disconnect)
        } else if (action.wait !== undefined) {
            await sleep(action.wait)
        } else {
            throw new Error(`Unknown socket action ${JSON.stringify(action)}`)
        }
    }

    // Wanted events first. They may arrive late, so poll until they do.
    const quiet = []
    for (const want of spec.expect ?? []) {
        if (want.none) { quiet.push(want); continue }

        const client = getClient(want.client)
        const filter = want.match
        const deadline = Date.now() + (want.timeoutMs ?? EVENT_WAIT_MS)
        let found = eventsSince(client, startSeq, want.event, filter, saved)[0]
        while (!found && Date.now() < deadline) {
            await sleep(50)
            found = eventsSince(client, startSeq, want.event, filter, saved)[0]
        }
        if (!found) {
            throw new Error(`${want.client} did not receive ${want.event}${filter ? ` matching ${JSON.stringify(resolveValue(filter, saved))}` : ""}. Received: ${JSON.stringify(client.events.filter(item => item.seq > startSeq).map(item => item.event))}`)
        }

        log.received.push({ client: want.client, event: want.event, data: found.data })
        const { match, none, client: _client, event: _event, timeoutMs, save, ...checks } = want
        checkExpectations({ status: undefined, body: found.data }, checks, saved)
        saveValues(found.data, save, saved)
    }

    // Events that must not come. Wait once, then look.
    if (quiet.length) {
        await sleep(spec.quietMs ?? QUIET_MS)
        for (const want of quiet) {
            const client = getClient(want.client)
            const unexpected = eventsSince(client, startSeq, want.event, want.match, saved)
            if (unexpected.length) {
                throw new Error(`${want.client} should not receive ${want.event}, but got ${JSON.stringify(unexpected[0].data)}`)
            }
        }
    }

    return log
}

module.exports = { runSocketStep, closeAllSockets }