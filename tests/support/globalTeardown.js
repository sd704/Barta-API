const { cleanup } = require("./cleanup")

// Runs once after every test, even when tests failed. Removes the data of this run from the database.
module.exports = async () => {
    try {
        await cleanup({ runId: process.env.TEST_RUN_ID })
    } catch (err) {
        console.error(`\nTest cleanup FAILED: ${err.message}\nThe test data is still in the database. Run: npm run test:cleanup\n`)
    }
}
