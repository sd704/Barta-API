const path = require("path")

// One id per test run (set in globalSetup). It is added to the test emails and to the results file name.
const RUN_ID = process.env.TEST_RUN_ID || String(Date.now())

// Every step of the run is appended to this file, one JSON object per line
const RESULTS_FILE = path.join(__dirname, "../../test-results", `run-${RUN_ID}.jsonl`)

module.exports = { RUN_ID, RESULTS_FILE }
