const fs = require("fs")
const path = require("path")

// Jest does not read .env. The database steps and the cleanup need URL (the database address) and JWTKEY.
// The values are set directly on process.env. Jest gives each test file its own copy of process.env, so
// process.loadEnvFile() (which writes to the real one) does not reach the test code.
// A variable that is already set wins over .env.
const parseEnvFile = (text) => {
    const values = {}
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith("#")) continue

        const equals = line.indexOf("=")
        if (equals < 0) continue

        const key = line.slice(0, equals).trim().replace(/^export\s+/, "")
        let value = line.slice(equals + 1).trim()
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1)
        }
        values[key] = value
    }
    return values
}

const loadEnv = () => {
    if (process.env.URL) return

    const file = path.join(__dirname, "../../.env")
    let values
    try {
        values = parseEnvFile(fs.readFileSync(file, "utf8"))
    } catch (err) {
        throw new Error(`Could not read Barta-API/.env (${err.message}). The tests that use the database need it.`)
    }

    for (const [key, value] of Object.entries(values)) {
        if (process.env[key] === undefined) process.env[key] = value
    }
    if (!process.env.URL) throw new Error("Barta-API/.env has no URL. The tests that use the database need it.")
}

module.exports = { loadEnv, parseEnvFile }
