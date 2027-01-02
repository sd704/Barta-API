const express = require("express")
const { tokenAuth } = require("../middleware/tokenAuth")
const { validateIds } = require("../middleware/paramValidation")
const { pagination } = require("../middleware/pagination")
const { validateCommentListTarget, validateCommentTarget, validateNewComment, validateCommentCreate, validateCommentUpdate, validateCommentHide } = require("../middleware/engagementValidation")
const { resolveJournalAccess } = require("../middleware/journalAccess")
const { requireCommentsOpen, loadCommentById, loadCommentParent, requireScopedCommentAccess, requireVisibleComment } = require("../middleware/commentAccess")
const { listComments, getComment, createComment, updateComment, hideComment, deleteComment, listReplies, createReply } = require("../controller/commentController")
const { readCursor } = require("../middleware/keysetCursor")
const { commentSort, replySort } = require("../services/commentServices/commentListService")
const commentRouter = express.Router()

const commentList = readCursor(() => commentSort)
const replyList = readCursor(() => replySort)

const commentContext = [loadCommentById, resolveJournalAccess, requireScopedCommentAccess]
const parentContext = [loadCommentParent, resolveJournalAccess, requireScopedCommentAccess]

commentRouter.get("/api/comments",
    tokenAuth, validateCommentListTarget, commentList, ...parentContext, pagination, listComments)

commentRouter.post("/api/comments",
    tokenAuth, validateCommentTarget, ...parentContext, validateNewComment, requireCommentsOpen, createComment)

commentRouter.get("/api/comments/:commentId/replies",
    tokenAuth, validateIds("commentId"), replyList, ...commentContext, requireVisibleComment, pagination, listReplies)

commentRouter.post("/api/comments/:commentId/replies",
    tokenAuth, validateIds("commentId"), ...commentContext, validateCommentCreate, requireCommentsOpen, requireVisibleComment, createReply)

commentRouter.get("/api/comments/:commentId",
    tokenAuth, validateIds("commentId"), ...commentContext, requireVisibleComment, getComment)

commentRouter.patch("/api/comments/:commentId",
    tokenAuth, validateIds("commentId"), ...commentContext, validateCommentUpdate, updateComment)

commentRouter.patch("/api/comments/hide/:commentId",
    tokenAuth, validateIds("commentId"), ...commentContext, validateCommentHide, hideComment)

commentRouter.delete("/api/comments/:commentId",
    tokenAuth, validateIds("commentId"), ...commentContext, deleteComment)

module.exports = commentRouter