const { loadEnv } = require("./loadEnv")

// Removes everything the tests created from the database. It runs by itself after a test run (globalTeardown),
// and by hand with: npm run test:cleanup
//
// The tests create users with an email that contains ".api.test.<RUN>@". Everything is found from those users:
// their journals, entries, comments, likes, bookmarks, follows, subscriptions, connections, blocks, chats and notifications.
const cleanup = async ({ runId, log = console.log } = {}) => {
    loadEnv()
    const mongoose = require("mongoose")

    const { User } = require("../../src/model/user")
    const { Journal } = require("../../src/model/journal")
    const { Entry } = require("../../src/model/entry")
    const { Comment } = require("../../src/model/comment")
    const { Like } = require("../../src/model/like")
    const { Bookmark } = require("../../src/model/bookmark")
    const { Follow } = require("../../src/model/follow")
    const { Subscription } = require("../../src/model/subscription")
    const { Connection } = require("../../src/model/connection")
    const { BlockList } = require("../../src/model/blocklist")
    const { Chat } = require("../../src/model/chat")
    const { Notification } = require("../../src/model/notification")

    await mongoose.connect(process.env.URL)

    try {
        const emailPattern = new RegExp(`\\.api\\.test\\.${runId ? runId : "\\d+"}@`, "i")
        const ids = (rows) => rows.map(row => row._id)

        const users = ids(await User.find({ email: emailPattern }, "_id").lean())
        const journals = ids(await Journal.find({ authorId: { $in: users } }, "_id").lean())
        const entries = ids(await Entry.find({ $or: [{ journalId: { $in: journals } }, { authorId: { $in: users } }] }, "_id").lean())
        const comments = ids(await Comment.find({ $or: [{ userId: { $in: users } }, { journalId: { $in: journals } }] }, "_id").lean())

        // A deleted account's rows are gone with it. A row that points to a user, journal, entry or comment of the run is removed here.
        const targets = [
            ["notifications", Notification, { $or: [{ recipientId: { $in: users } }, { actorId: { $in: users } }, { journalId: { $in: journals } }, { entryId: { $in: entries } }, { commentId: { $in: comments } }] }],
            ["likes", Like, { $or: [{ userId: { $in: users } }, { entryId: { $in: entries } }] }],
            ["bookmarks", Bookmark, { $or: [{ userId: { $in: users } }, { entryId: { $in: entries } }] }],
            ["comments", Comment, { _id: { $in: comments } }],
            ["follows", Follow, { $or: [{ followerId: { $in: users } }, { journalId: { $in: journals } }] }],
            ["subscriptions", Subscription, { $or: [{ subscriberId: { $in: users } }, { authorId: { $in: users } }] }],
            ["connections", Connection, { $or: [{ senderId: { $in: users } }, { receiverId: { $in: users } }] }],
            ["blocks", BlockList, { $or: [{ senderId: { $in: users } }, { receiverId: { $in: users } }] }],
            ["chats", Chat, { participants: { $in: users } }],
            ["entries", Entry, { _id: { $in: entries } }],
            ["journals", Journal, { _id: { $in: journals } }],
            ["users", User, { _id: { $in: users } }],
        ]

        if (!users.length) {
            log(`Test cleanup: no test accounts found${runId ? ` for run ${runId}` : ""}, nothing to remove.`)
        }

        const removed = {}
        for (const [name, Model, filter] of targets) {
            removed[name] = (await Model.deleteMany(filter)).deletedCount
        }

        // Check the database is clean
        let left = 0
        for (const [, Model, filter] of targets) left += await Model.countDocuments(filter)

        if (users.length) {
            log(`Test cleanup: removed ${Object.entries(removed).map(([name, count]) => `${count} ${name}`).join(", ")}.`)
        }
        if (left) log(`Test cleanup: WARNING ${left} test rows are still in the database.`)

        return { removed, left }
    } finally {
        await mongoose.disconnect()
    }
}

// npm run test:cleanup removes the data of every run. RUN_ID=<number> limits it to one run.
if (require.main === module) {
    cleanup({ runId: process.env.RUN_ID })
        .then(() => process.exit(0))
        .catch((err) => { console.error(err); process.exit(1) })
}

module.exports = { cleanup }
