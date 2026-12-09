const fs = require("fs")
const path = require("path")
const { defineSection } = require("./helpers/sectionRunner")
const { closeAllSockets } = require("./helpers/socketSteps")
const { closeDb } = require("./helpers/dbSteps")

// Every file in tests/sections becomes one describe block, in file-name order
const sectionsDir = path.join(__dirname, "sections")
const files = fs.readdirSync(sectionsDir).filter(file => file.endsWith(".json")).sort()

for (const file of files) {
    defineSection(JSON.parse(fs.readFileSync(path.join(sectionsDir, file), "utf8")))
}

// Close what the steps opened, so Jest can exit
afterAll(async () => {
    closeAllSockets()
    await closeDb()
})
