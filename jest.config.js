module.exports = {
    testEnvironment: "node",
    testMatch: ["<rootDir>/tests/**/*.test.js"],
    // Checks that the API is running before any test starts
    globalSetup: "<rootDir>/tests/support/globalSetup.js",
    // Removes the test data from the database after the last test
    globalTeardown: "<rootDir>/tests/support/globalTeardown.js",
    // Steps share state (saved ids, login cookies), so run one file at a time, in order
    maxWorkers: 1,
    // Entry and journal changes wait for the AI summary, which can take a while
    testTimeout: 90000,
}