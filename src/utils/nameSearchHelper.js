// "  John   SMITH " -> "john smith". Used for the stored names and for the search text, so both compare the same way.
const normalizeName = text => text.trim().replace(/\s+/g, " ").toLowerCase()

// The name from each word onwards: "Mary Ann Smith" -> ["mary ann smith", "ann smith", "smith"].
// A name search matches the start of one of these, which an index can answer.
const nameStarts = fullName => {
    const words = normalizeName(fullName).split(" ")
    return words.map((word, index) => words.slice(index).join(" "))
}

module.exports = { normalizeName, nameStarts }
