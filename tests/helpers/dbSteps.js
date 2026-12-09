const { loadEnv } = require("../support/loadEnv")

// A few steps need the database itself: no route creates a subscription, and some checks look for rows that no route shows.
// The test process opens its own connection to the same database as the API, the first time a step needs it.
let connected = false
let mongoose

const MODELS = {
    User: "user", Journal: "journal", Entry: "entry", Comment: "comment", Like: "like", Bookmark: "bookmark",
    Follow: "follow", Subscription: "subscription", Connection: "connection", BlockList: "blocklist",
    Chat: "chat", Notification: "notification",
}

const getModel = async (name) => {
    if (!MODELS[name]) throw new Error(`Unknown model ${name}. Use one of ${Object.keys(MODELS).join(", ")}`)

    if (!connected) {
        loadEnv()
        mongoose = require("mongoose")
        await mongoose.connect(process.env.URL)
        connected = true
    }
    return require(`../../src/model/${MODELS[name]}`)[name]
}

const plain = (value) => JSON.parse(JSON.stringify(value))

// ops:
//   insert    db.doc is saved. Result: { data: the saved row }
//   count     Result: { count }
//   find      The first row that matches db.filter. Result: { data: row or null }
//   findAll   Every matching row. Result: { data: [rows] }
//   update    db.update is applied to every row that matches db.filter. Result: { modified }
//   delete    Every matching row is removed. Result: { deleted }
// Ids written as text are cast by the model. The result is plain JSON, so ids are text.
const runDbStep = async (db) => {
    const Model = await getModel(db.model)

    switch (db.op) {
        case "insert": return { data: plain(await Model.create(db.doc)) }
        case "count": return { count: await Model.countDocuments(db.filter ?? {}) }
        case "find": return { data: plain(await Model.findOne(db.filter ?? {}).lean()) }
        case "findAll": return { data: plain(await Model.find(db.filter ?? {}).lean()) }
        case "update": return { modified: (await Model.updateMany(db.filter ?? {}, db.update)).modifiedCount }
        case "delete": return { deleted: (await Model.deleteMany(db.filter ?? {})).deletedCount }
        default: throw new Error(`Unknown db op ${db.op}`)
    }
}

const closeDb = async () => {
    if (connected) {
        await mongoose.disconnect()
        connected = false
    }
}

module.exports = { runDbStep, closeDb }
