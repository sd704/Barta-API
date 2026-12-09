const fs = require("fs")
const path = require("path")
const { RUN_ID, RESULTS_FILE } = require("./runInfo")

// Every step's result, as one JSON line per step, in test-results/run-<RUN_ID>.jsonl
const record = (entry) => {
    fs.mkdirSync(path.dirname(RESULTS_FILE), { recursive: true })
    fs.appendFileSync(RESULTS_FILE, JSON.stringify({ runId: RUN_ID, ...entry }) + "\n")
}

// The same progress lines the terminal shows (PASS/FAIL per step), kept in test-results/run-<RUN_ID>.log
// so they can be read after the run. The terminal keeps only a little history.
const LOG_FILE = path.join(path.dirname(RESULTS_FILE), `run-${RUN_ID}.log`)

const logLine = (text) => {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true })
    fs.appendFileSync(LOG_FILE, text + "\n")
    process.stdout.write(text + "\n")
}

module.exports = { record, logLine, LOG_FILE }
