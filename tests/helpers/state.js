const { RUN_ID } = require("./runInfo")

// Values saved by steps, shared by every section of the run.
// <RUN> is a number that is different on every run. It goes into the test emails, so a run does not need an empty database.
const saved = { MISSING_ID: "64b000000000000000000000", BAD_ID: "not-an-id", RUN: RUN_ID }

module.exports = { saved }
