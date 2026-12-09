const { BASE_URL, send, storeToken, readToken } = require("./apiClient")
const { resolveValue } = require("./values")
const { resolveRequest } = require("./requestHelper")
const { checkExpectations, saveValues } = require("./assertions")
const { runDbStep } = require("./dbSteps")
const { runSocketStep } = require("./socketSteps")
const { record, logLine } = require("./recorder")
const { saved } = require("./state")

const kindOf = (step) => {
    if (step.requests) return "parallel"
    if (step.db) return "db"
    if (step.socket) return "socket"
    return "http"
}

// One normal request: send, check, save.
const runHttpStep = async (step, entry) => {
    const request = resolveRequest(step, saved)
    entry.url = BASE_URL + request.path
    entry.requestBody = request.rawBody ?? request.body ?? null

    const response = await send(request)
    entry.actualStatus = response.status
    entry.actualBody = response.body

    if (step.storeCookieAs) storeToken(step.storeCookieAs, response.setCookies)
    if (step.saveToken) saved[step.saveToken] = readToken(response.setCookies)

    checkExpectations(response, step.expect, saved)
    saveValues(response.body, step.save, saved)
}

// Several requests at the same moment. Each request can carry its own expect.
// expect.statusesAnyOrder: the statuses of all requests, in any order, for example [201, 409].
const runParallelStep = async (step, entry) => {
    const requests = step.requests.map(request => resolveRequest(request, saved))
    entry.url = BASE_URL
    entry.requestBody = requests.map(request => ({ as: request.as, method: request.method, path: request.path, body: request.body ?? null }))

    const responses = await Promise.all(requests.map(request => send(request)))
    entry.actualStatus = responses.map(response => response.status)
    entry.actualBody = responses.map(response => response.body)

    const wantedStatuses = step.expect?.statusesAnyOrder
    if (wantedStatuses) {
        const actual = [...entry.actualStatus].sort((a, b) => a - b)
        const wanted = [...wantedStatuses].sort((a, b) => a - b)
        if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
            throw new Error(`expected statuses ${JSON.stringify(wanted)} in any order, got ${JSON.stringify(actual)}. Bodies: ${JSON.stringify(entry.actualBody)}`)
        }
    }

    step.requests.forEach((request, index) => {
        if (request.expect) checkExpectations(responses[index], request.expect, saved)
    })
}

// A step on the database itself. The checks read the result: { data }, { count } and so on.
const runDbOnlyStep = async (step, entry) => {
    const db = { ...step.db, doc: resolveValue(step.db.doc ?? {}, saved), filter: resolveValue(step.db.filter ?? {}, saved), update: resolveValue(step.db.update ?? {}, saved) }
    entry.url = `database:${db.model}.${db.op}`
    entry.requestBody = { filter: db.filter, doc: db.doc, update: db.update }

    const result = await runDbStep(db)
    entry.actualBody = result

    checkExpectations({ status: undefined, body: result }, step.expect ?? {}, saved)
    saveValues(result, step.save, saved)
}

const runSocketOnlyStep = async (step, entry) => {
    entry.url = BASE_URL
    entry.requestBody = step.socket.actions ?? []

    const log = await runSocketStep(step.socket, saved)
    entry.actualBody = log
}

const RUNNERS = { http: runHttpStep, parallel: runParallelStep, db: runDbOnlyStep, socket: runSocketOnlyStep }

// Jest prints a test file's results only when the whole file has finished. All sections are one file,
// so each step is written to the terminal and to test-results/run-<RUN_ID>.log here, as soon as it ends.
const progressLine = (text) => logLine(text)

const progress = (entry) => {
    const mark = entry.passed ? "PASS" : "FAIL"
    const problem = entry.error ? `\n        ${entry.error.split("\n")[0]}` : ""
    progressLine(`  ${mark}  ${entry.step}. ${entry.title}  (${entry.durationMs} ms)${problem}`)
}

// Turns one section file (see tests/sections and tests/FORMAT.md) into a Jest describe block with one test per step.
// Steps run in order. The values they save are shared by all sections.
const defineSection = (section) => {
    describe(`${section.section}. ${section.title}`, () => {
        beforeAll(() => {
            progressLine(`\n${section.section}. ${section.title}`)
        })

        for (const step of section.steps) {
            const name = `Step ${step.step}. ${step.title}`

            const run = async () => {
                const kind = kindOf(step)
                const entry = {
                    section: section.section,
                    step: step.step,
                    title: step.title,
                    as: step.as ?? null,
                    method: kind === "http" ? step.method : kind.toUpperCase(),
                    url: null,
                    requestBody: null,
                    expectedStatus: step.expect?.status ?? step.expect?.statusIn ?? step.expect?.statusesAnyOrder ?? null,
                    expectedMessage: step.expect?.message ?? null,
                    actualStatus: null,
                    actualBody: null,
                    passed: false,
                    error: null,
                    timestamp: new Date().toISOString(),
                    durationMs: 0,
                }
                const started = Date.now()

                try {
                    await RUNNERS[kind](step, entry)
                    entry.passed = true
                } catch (err) {
                    entry.error = err.message
                    throw err
                } finally {
                    entry.durationMs = Date.now() - started
                    record(entry)
                    progress(entry)
                }
            }

            // skip: "reason" marks a step that depends on a known bug. It is listed, but not run.
            if (step.skip) test.skip(`${name} (skipped: ${step.skip})`, run)
            else test(name, run, step.timeoutMs)
        }
    })
}

module.exports = { defineSection }
