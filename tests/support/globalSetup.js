const API_URL = process.env.API_URL || "http://localhost:7000"

// Runs once before the tests. The tests do not start the API, so stop early with a clear message when it is not running.
module.exports = async () => {
    // One id for the whole run. It keeps the test accounts unique, and names the results file.
    process.env.TEST_RUN_ID = String(Date.now())

    try {
        // Any answer is fine here, even a 404. We only need to know that something is listening.
        await fetch(API_URL, { signal: AbortSignal.timeout(5000) })
    } catch {
        throw new Error(`The API is not running at ${API_URL}. Start it with "npm run dev" in another terminal, wait for "Server listening on PORT 7000", then run the tests again.`)
    }
}
