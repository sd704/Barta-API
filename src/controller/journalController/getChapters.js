// Adding, renaming and reordering chapters is done by PATCH "/api/journals/:jid" (updateJournal "chapters")

// For GET "/api/journals/:jid/chapters" -> Return Chapters in reading order
const getChapters = async (req, res) => {

    // Sorted Chapters
    const chapters = [...req.journal.chapters].sort((a, b) => a.order - b.order)
    res.status(200).json({ message: "Journal chapters retrieved successfully", data: chapters })
}

module.exports = { getChapters }
