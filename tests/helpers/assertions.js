const { resolveText, resolveValue, getPath } = require("./values")

// Every kind of check a step can ask for. The step keys are listed in tests/FORMAT.md.
// "response" is { status, body }. Paths such as "data.title" are read from the body.
const EXPECT_KEYS = [
    "status", "statusIn", "message", "messageMatches",
    "json", "exists", "absent", "type", "matches", "min", "max",
    "length", "minLength", "maxLength", "has", "hasNo"
]

const typeOf = (value) => {
    if (value === null || value === undefined) return "null"
    if (Array.isArray(value)) return "array"
    return typeof value
}

// A "where" is { "path inside the item": value }. An item matches when every path has that value.
const itemMatches = (item, where, saved) => {
    return Object.entries(where).every(([dottedPath, expected]) => {
        const actual = getPath(item, dottedPath)
        const wanted = resolveValue(expected, saved)
        return JSON.stringify(actual) === JSON.stringify(wanted)
    })
}

const asList = (value) => (Array.isArray(value) ? value : [value])

const listAt = (body, dottedPath) => {
    const list = getPath(body, dottedPath)
    if (!Array.isArray(list)) throw new Error(`${dottedPath} is not a list, it is ${JSON.stringify(list)}`)
    return list
}

// Throws an Error that says which check failed. Does nothing when every check holds.
const checkExpectations = (response, expected, saved) => {
    const { status, body } = response
    const fail = (text) => { throw new Error(text) }

    if (expected.status !== undefined && status !== expected.status) {
        fail(`expected status ${expected.status}, got ${status}. Body: ${JSON.stringify(body)}`)
    }
    if (expected.statusIn !== undefined && !expected.statusIn.includes(status)) {
        fail(`expected status in ${JSON.stringify(expected.statusIn)}, got ${status}. Body: ${JSON.stringify(body)}`)
    }

    if (expected.message !== undefined) {
        const wanted = resolveText(expected.message, saved)
        if (body?.message !== wanted) fail(`expected message ${JSON.stringify(wanted)}, got ${JSON.stringify(body?.message)}`)
    }
    if (expected.messageMatches !== undefined) {
        if (!new RegExp(expected.messageMatches).test(String(body?.message))) {
            fail(`message ${JSON.stringify(body?.message)} does not match /${expected.messageMatches}/`)
        }
    }

    for (const [dottedPath, wanted] of Object.entries(expected.json ?? {})) {
        const actual = getPath(body, dottedPath)
        const resolved = resolveValue(wanted, saved)
        if (JSON.stringify(actual) !== JSON.stringify(resolved)) {
            fail(`${dottedPath}: expected ${JSON.stringify(resolved)}, got ${JSON.stringify(actual)}`)
        }
    }

    for (const dottedPath of expected.exists ?? []) {
        const actual = getPath(body, dottedPath)
        if (actual === undefined || actual === null) fail(`${dottedPath} should exist, but it is ${actual}`)
    }
    for (const dottedPath of expected.absent ?? []) {
        const actual = getPath(body, dottedPath)
        if (actual !== undefined && actual !== null) fail(`${dottedPath} should be absent, but it is ${JSON.stringify(actual)}`)
    }

    for (const [dottedPath, wantedType] of Object.entries(expected.type ?? {})) {
        const actual = typeOf(getPath(body, dottedPath))
        if (actual !== wantedType) fail(`${dottedPath}: expected type ${wantedType}, got ${actual}`)
    }
    for (const [dottedPath, pattern] of Object.entries(expected.matches ?? {})) {
        const actual = getPath(body, dottedPath)
        if (!new RegExp(pattern).test(String(actual))) fail(`${dottedPath}: ${JSON.stringify(actual)} does not match /${pattern}/`)
    }

    for (const [dottedPath, limit] of Object.entries(expected.min ?? {})) {
        const actual = getPath(body, dottedPath)
        const wanted = resolveValue(limit, saved)
        if (typeof actual !== "number" || actual < wanted) fail(`${dottedPath}: expected at least ${wanted}, got ${JSON.stringify(actual)}`)
    }
    for (const [dottedPath, limit] of Object.entries(expected.max ?? {})) {
        const actual = getPath(body, dottedPath)
        const wanted = resolveValue(limit, saved)
        if (typeof actual !== "number" || actual > wanted) fail(`${dottedPath}: expected at most ${wanted}, got ${JSON.stringify(actual)}`)
    }

    for (const [dottedPath, count] of Object.entries(expected.length ?? {})) {
        const list = listAt(body, dottedPath)
        const wanted = resolveValue(count, saved)
        if (list.length !== wanted) fail(`${dottedPath}: expected ${wanted} items, got ${list.length}`)
    }
    for (const [dottedPath, count] of Object.entries(expected.minLength ?? {})) {
        const list = listAt(body, dottedPath)
        if (list.length < count) fail(`${dottedPath}: expected at least ${count} items, got ${list.length}`)
    }
    for (const [dottedPath, count] of Object.entries(expected.maxLength ?? {})) {
        const list = listAt(body, dottedPath)
        if (list.length > count) fail(`${dottedPath}: expected at most ${count} items, got ${list.length}`)
    }

    // has: the list at the path has an item that matches. hasNo: it has no such item.
    for (const [dottedPath, wheres] of Object.entries(expected.has ?? {})) {
        const list = listAt(body, dottedPath)
        for (const where of asList(wheres)) {
            if (!list.some(item => itemMatches(item, where, saved))) {
                fail(`${dottedPath}: no item matches ${JSON.stringify(resolveValue(where, saved))}. Items: ${JSON.stringify(list)}`)
            }
        }
    }
    for (const [dottedPath, wheres] of Object.entries(expected.hasNo ?? {})) {
        const list = listAt(body, dottedPath)
        for (const where of asList(wheres)) {
            if (list.some(item => itemMatches(item, where, saved))) {
                fail(`${dottedPath}: an item matches ${JSON.stringify(resolveValue(where, saved))}, but none should`)
            }
        }
    }
}

// Reads { NAME: "path" } from the body into the saved values.
const saveValues = (body, saveMap, saved) => {
    for (const [name, dottedPath] of Object.entries(saveMap ?? {})) {
        const value = getPath(body, dottedPath)
        if (value === undefined) throw new Error(`Could not save ${name}: ${dottedPath} is missing from the response`)
        saved[name] = value
    }
}

module.exports = { checkExpectations, saveValues, itemMatches, EXPECT_KEYS }
