const fs = require("fs")
const path = require("path")
const { PLACEHOLDER } = require("../helpers/values")
const { EXPECT_KEYS } = require("../helpers/assertions")

// Checks the files in tests/sections without calling the API: npm run test:check
//   - the file is valid JSON in the shape of tests/FORMAT.md
//   - every placeholder such as <ALICE_ID> is saved by an earlier step
//   - every role that sends a request or opens a socket has logged in (storeCookieAs) in an earlier step
const sectionsDir = path.join(__dirname, "../sections")

const STEP_KEYS = ["step", "title", "as", "method", "path", "body", "rawBody", "headers", "cookie", "expect", "save",
    "storeCookieAs", "saveToken", "note", "skip", "timeoutMs", "requests", "db", "socket"]
const REQUEST_KEYS = ["as", "method", "path", "body", "rawBody", "headers", "cookie", "expect", "note"]
const BUILT_IN = new Set(["MISSING_ID", "BAD_ID", "RUN"])
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
const DB_OPS = ["insert", "count", "find", "findAll", "update", "delete"]
const DB_MODELS = ["User", "Journal", "Entry", "Comment", "Like", "Bookmark", "Follow", "Subscription", "Connection", "BlockList", "Chat", "Notification"]
const SOCKET_ACTIONS = ["connect", "emit", "disconnect", "wait", "request"]

// --files 05,06   check only the files that start with these numbers
// --shape-only    skip the placeholder and login checks, which need the earlier sections to exist
const validate = ({ only = null, shapeOnly = false } = {}) => {
    const errors = []
    const saved = new Set(BUILT_IN)
    const roles = new Set(["Logged out"])
    const counts = { sections: 0, steps: 0, http: 0, parallel: 0, db: 0, socket: 0, skipped: 0 }

    const files = fs.readdirSync(sectionsDir).filter(file => file.endsWith(".json") && (!only || only.includes(file.slice(0, 2)))).sort()

    for (const file of files) {
        let section
        try {
            section = JSON.parse(fs.readFileSync(path.join(sectionsDir, file), "utf8"))
        } catch (err) {
            errors.push(`${file}: not valid JSON (${err.message})`)
            continue
        }
        counts.sections++

        const where = (step) => `${file} step ${step?.step ?? "?"}`
        const fileNumber = Number(file.slice(0, 2))
        if (section.section !== fileNumber) errors.push(`${file}: "section" is ${section.section}, but the file name starts with ${file.slice(0, 2)}`)
        if (!section.title || !Array.isArray(section.steps) || !section.steps.length) errors.push(`${file}: needs a title and a list of steps`)

        // Placeholders used in any value of x must already be saved
        const checkPlaceholders = (value, label) => {
            if (typeof value === "string") {
                for (const match of value.matchAll(PLACEHOLDER)) {
                    const name = match[1]
                    const base = name.endsWith("_UPPER") ? name.slice(0, -"_UPPER".length) : null
                    if (!saved.has(name) && !(base && saved.has(base))) errors.push(`${label}: <${name}> is used before any step saves it`)
                }
            } else if (Array.isArray(value)) {
                value.forEach(item => checkPlaceholders(item, label))
            } else if (value && typeof value === "object") {
                Object.values(value).forEach(item => checkPlaceholders(item, label))
            }
        }

        const checkExpect = (expect, label, { needStatus }) => {
            if (!expect || typeof expect !== "object") { errors.push(`${label}: needs an expect`); return }
            for (const key of Object.keys(expect)) {
                if (!EXPECT_KEYS.includes(key) && key !== "statusesAnyOrder") errors.push(`${label}: unknown expect key "${key}"`)
            }
            if (needStatus && expect.status === undefined && expect.statusIn === undefined) errors.push(`${label}: expect needs status or statusIn`)
        }

        const checkRole = (role, label) => {
            if (!role) errors.push(`${label}: "as" is missing`)
            else if (!roles.has(role)) errors.push(`${label}: ${role} has not logged in yet. An earlier step needs storeCookieAs: "${role}"`)
        }

        const seen = new Set()
        for (const step of section.steps ?? []) {
            const label = where(step)
            counts.steps++
            if (step.skip) counts.skipped++

            if (typeof step.step !== "string" || !step.step) errors.push(`${label}: "step" must be a non-empty string`)
            if (seen.has(step.step)) errors.push(`${label}: step number is used twice`)
            seen.add(step.step)
            if (!step.title) errors.push(`${label}: needs a title`)
            for (const key of Object.keys(step)) {
                if (!STEP_KEYS.includes(key)) errors.push(`${label}: unknown key "${key}"`)
            }

            const kinds = ["requests", "db", "socket"].filter(key => step[key])
            if (kinds.length > 1) errors.push(`${label}: use only one of requests, db and socket`)

            if (step.requests) {
                counts.parallel++
                if (!Array.isArray(step.requests) || step.requests.length < 2) errors.push(`${label}: requests needs at least 2 requests`)
                for (const [index, request] of (step.requests ?? []).entries()) {
                    const requestLabel = `${label} request ${index + 1}`
                    for (const key of Object.keys(request)) if (!REQUEST_KEYS.includes(key)) errors.push(`${requestLabel}: unknown key "${key}"`)
                    checkRole(request.as, requestLabel)
                    if (!METHODS.includes(request.method)) errors.push(`${requestLabel}: bad method ${request.method}`)
                    if (typeof request.path !== "string" || !request.path.startsWith("/")) errors.push(`${requestLabel}: path must start with /`)
                    if (request.expect) checkExpect(request.expect, requestLabel, { needStatus: false })
                    checkPlaceholders(request, requestLabel)
                }
                checkExpect(step.expect ?? {}, label, { needStatus: false })
            } else if (step.db) {
                counts.db++
                if (!DB_MODELS.includes(step.db.model)) errors.push(`${label}: db.model must be one of ${DB_MODELS.join(", ")}`)
                if (!DB_OPS.includes(step.db.op)) errors.push(`${label}: db.op must be one of ${DB_OPS.join(", ")}`)
                checkPlaceholders(step.db, label)
                checkExpect(step.expect ?? {}, label, { needStatus: false })
            } else if (step.socket) {
                counts.socket++
                const actions = step.socket.actions
                if (!Array.isArray(actions) || !actions.length) errors.push(`${label}: socket.actions must be a list`)
                const open = new Set()
                for (const [index, action] of (actions ?? []).entries()) {
                    const actionLabel = `${label} action ${index + 1}`
                    const kind = SOCKET_ACTIONS.find(name => action[name] !== undefined)
                    if (!kind) { errors.push(`${actionLabel}: needs one of ${SOCKET_ACTIONS.join(", ")}`); continue }
                    if (kind === "connect") {
                        if (action.cookie === undefined) checkRole(action.as, actionLabel)
                        open.add(action.connect)
                        if (action.expectRefused) open.delete(action.connect)
                    }
                    if (kind === "emit" && !action.event) errors.push(`${actionLabel}: emit needs an event`)
                    if (kind === "request") {
                        const request = action.request
                        if (!(request.as && request.storeCookieAs === request.as)) checkRole(request.as, actionLabel)
                        if (!METHODS.includes(request.method)) errors.push(`${actionLabel}: bad method ${request.method}`)
                        if (typeof request.path !== "string" || !request.path.startsWith("/")) errors.push(`${actionLabel}: path must start with /`)
                        checkExpect(request.expect, actionLabel, { needStatus: true })
                        for (const name of Object.keys(request.save ?? {})) saved.add(name)
                        if (request.storeCookieAs) roles.add(request.storeCookieAs)
                    }
                    checkPlaceholders(action, actionLabel)
                }
                for (const [index, want] of (step.socket.expect ?? []).entries()) {
                    const wantLabel = `${label} expect ${index + 1}`
                    if (!want.client || !want.event) errors.push(`${wantLabel}: needs client and event`)
                    const { client, event, match, none, timeoutMs, save, ...checks } = want
                    checkPlaceholders({ match, ...checks }, wantLabel)
                    checkExpect(checks, wantLabel, { needStatus: false })
                    for (const name of Object.keys(save ?? {})) saved.add(name)
                }
            } else {
                counts.http++
                // A login step is sent as the role it creates, so that role does not exist yet
                if (!(step.as && step.storeCookieAs === step.as)) checkRole(step.as, label)
                if (!METHODS.includes(step.method)) errors.push(`${label}: bad method ${step.method}`)
                if (typeof step.path !== "string" || !step.path.startsWith("/")) errors.push(`${label}: path must start with /`)
                checkExpect(step.expect, label, { needStatus: true })

                // A new account needs an email that the cleanup can find
                if (step.method === "POST" && step.path === "/api/users" && step.expect?.status === 201) {
                    const email = String(step.body?.email ?? "")
                    if (!/\.api\.test\.<RUN>@/i.test(email)) errors.push(`${label}: the email must contain ".api.test.<RUN>@", or the cleanup cannot remove the account`)
                }
            }

            if (!step.socket) checkPlaceholders({ ...step, expect: undefined, save: undefined, socket: undefined }, label)
            if (step.expect && !step.socket) checkPlaceholders(step.expect, label)

            // What the step saves is available to later steps
            for (const name of Object.keys(step.save ?? {})) saved.add(name)
            if (step.saveToken) saved.add(step.saveToken)
            if (step.storeCookieAs) roles.add(step.storeCookieAs)
        }
    }

    return { errors, counts }
}

if (require.main === module) {
    const { errors, counts } = validate()
    if (errors.length) {
        console.error(errors.map(error => `  ${error}`).join("\n"))
        console.error(`\n${errors.length} problem(s) in tests/sections`)
        process.exit(1)
    }
    console.log(`tests/sections ok: ${counts.sections} sections, ${counts.steps} steps (${counts.http} requests, ${counts.parallel} at the same time, ${counts.db} database, ${counts.socket} socket, ${counts.skipped} skipped)`)
}

module.exports = { validate }
