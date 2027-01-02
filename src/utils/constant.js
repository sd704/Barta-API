const USER_NAME_MAX = 50 // First and last name, each. Same limit as the frontend.
const PASSWORD_MIN = 8
const PASSWORD_MAX = 20
const USER_ABOUT_MAX = 60
const USER_DESCRIPTION_MAX = 200
const AGE_MIN = 18
const AGE_MAX = 120
const GENDERS = ["male", "female", "other"]

const SAFE_DATA = ["_id", "firstName", "lastName", "fullName", "email", "about", "description", "age", "gender", "pfp"]
const PERSON_CARD_FIELDS = SAFE_DATA.filter(field => !["description", "age", "gender"].includes(field)) // Another person in search, lists and requests. The left out fields are only sent when a profile is opened.
const ALLOWED_UPDATES = ["firstName", "lastName", "about", "description", "age", "gender", "pfp"]
const PUBLIC_PROFILE_FIELDS = ["firstName", "lastName", "fullName", "pfp", "about"]
const AUTHOR_CARD_FIELDS = ["firstName", "lastName", "fullName", "pfp"]
const USER_NAME_FIELDS = ["firstName", "lastName", "fullName"]
const CHAT_USER_FIELDS = ["fullName", "firstName", "lastName", "pfp", "email"]
const ENTRY_FIELDS = ["chapterId", "type", "title", "preview", "body", "mood", "tags", "createdAt", "updatedAt"]

const VISIBILITIES = ["public", "private", "friends", "selected", "subscribed"]
const JOURNAL_STATUSES = ["active", "paused", "completed", "archived"]
const JOURNAL_SORTS = ["updated", "alpha", "created", "manual"]
const ENTRY_TYPES = ["journal", "decision", "milestone", "failure", "lesson", "launch"]
const FOLLOW_STATUSES = ["pending", "active"]
const FOLLOW_DECISIONS = ["active", "rejected"]

// If Journal visibility is key, Entry visibility can be any one of the values
const ENTRY_VISIBILITY_BY_JOURNAL = {
    private: ["private"],
    friends: ["friends", "private"],
    subscribed: ["subscribed", "private"],
    selected: ["selected", "private"],
    public: ["public", "private", "friends"]
}

const JOURNAL_TITLE_MAX = 140
const JOURNAL_ABOUT_MAX = 500
const JOURNAL_CATEGORY_MAX = 30
const CHAPTER_TITLE_MAX = 120
const MAX_CHAPTERS = 100
const PROGRESS_MIN = 0
const PROGRESS_MAX = 100

const ENTRY_TITLE_MAX = 180
const ENTRY_PREVIEW_MAX = 280
const ENTRY_BODY_MAX = 100000
const ENTRY_MOOD_MAX = 40
const TAG_MAX_LENGTH = 30
const MAX_TAGS = 5
const WORDS_PER_MINUTE = 200

const COMMENT_TEXT_MAX = 2000
const MESSAGE_TEXT_MAX = 100

const COVER_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const MAX_COVER_LENGTH = 700000

const SUBSCRIPTION_PRICE = { amount: 0, currency: "rupee" }

const NOTIFICATION_TYPES = [
    "connection_request",       // A friend request was sent. Goes to the person who received request.
    "connection_accepted",      // A friend request was accepted. Goes to the person who sent it.
    "journey_followed",         // Someone followed a journal. Goes to the journal's owner.
    "follow_request",           // Someone asked to follow a selected journal. Goes to the journal's owner.
    "follow_approved",          // A follow request was approved. Goes to the follower.
    "follow_approved_summary",  // A journal went public and its pending requests were approved together. One row goes to the owner.
    "follow_removed",           // The journal became private, or friends-only and they are not a friend, so this follower or requester was removed. One row per journal, goes to the former follower.
    "journal_access_changed",   // A visibility change took full access away (a non-payer when it went subscribed) or gave it back. One row per journal, goes to the follower.
    "journal_deleted",          // The journal was deleted. One row per follower. Stores the journal title and author name, and no journal id, because the journal is gone.
    "journal_created",          // An author a person pays started a journal. One row per subscriber. The author and the journal are loaded when the list is read.
    "journey_entry",            // A new entry, or an entry that became readable. Goes to the journal's active followers.
    "journey_completed",        // A journal was marked completed. Goes to the journal's active followers.
    "post_likes",               // People liked an entry, kept as one row. Goes to the entry's author.
    "post_comment",             // Someone commented on an entry. Goes to the journal's owner.
    "journal_comment",          // Someone commented on a journal. Goes to the journal's owner.
    "comment_reply"             // Someone replied in a thread. Goes to the comment's author and everyone who already replied.
]

// Filters on the notifications page.
const NOTIFICATION_FILTERS = {
    connections: ["connection_request", "connection_accepted"],
    journals: ["journey_followed", "follow_request", "follow_approved", "follow_approved_summary", "follow_removed", "journal_access_changed", "journal_deleted", "journal_created", "journey_entry", "journey_completed", "journal_comment"],
    posts: ["post_likes", "post_comment"],
    comments: ["post_comment", "journal_comment", "comment_reply"],
    replies: ["comment_reply"]
}

const NOTIFICATION_ACTORS_SHOWN = 5 // How many people a grouped shows, Likes row show 5 people + remaining count
const NOTIFICATION_EXCERPT_MAX = 160 // Entry preview length in row
const NOTIFICATION_COMMENT_PREVIEW_MAX = 200 // Comment preview length in row
const NOTIFICATION_TTL_SECONDS = 6 * 30 * 24 * 60 * 60 // 6 months

const DEFAULT_PAGE_LIMIT = 10 // Used when the client sends no valid limit, on every list route
const MAX_PAGE_LIMIT = 50 // A larger limit is reduced to this
const NAME_COLLATION = { locale: "en", strength: 2 } // Name order that ignores upper and lower case. The index on User uses the same one.
const SEARCH_TEXT_MIN = 2
const SEARCH_TEXT_MAX = 50
const SEARCH_FILTERS = ["discover", "received", "pending", "connected", "blocked"] // Named after the tabs of the People page
const SUGGESTION_LIMIT = 5
const LIST_SEARCH_MAX = 100 // The ?search= of the journal and library lists
const LIBRARY_JOURNAL_SORTS = ["active", "created", "alpha"]
const BOOKMARK_SORTS = ["newest", "oldest", "alpha"]
const FOLDER_PREVIEW_COUNT = 5 // Bookmarks sent with each folder of the Library

const LOGIN_LIFE_SECONDS = 7 * 24 * 60 * 60 // The login token and its cookie

const MINUTE_MS = 60 * 1000
const RATE_LIMITS = {
    loginPerEmail: { windowMs: 15 * MINUTE_MS, limit: 10 },
    loginPerNetwork: { windowMs: 15 * MINUTE_MS, limit: 100 },
    signup: { windowMs: 60 * MINUTE_MS, limit: 50 },
    search: { windowMs: MINUTE_MS, limit: 120 } // Leaves room for suggestions while typing
}

// How often one user may send each socket event per window. Far above what the app sends.
const SOCKET_LIMIT_WINDOW_MS = 10 * 1000
const SOCKET_LIMITS = {
    "joinRoom": 50,
    "presence:subscribe": 50,
    "sendMessage": 30,
    "updateMsgSeen": 100,
    "typing": 100
}

const REQUEST_TIMEOUT_MS = 15 * 1000
const SUMMARY_RETRIES = 2 // Extra tries after the first summary request fails
const SUMMARY_TEXT_MAX = 20000

const SUMMARY_QUERY = `The following JSON data is from a Journal, which has Chapters, and Chapters has Entries.
Summarize this data into a paragraph or two, which is easy to read, should be less than 1000 characters.
You don't have to mention chapter/entry title or numbers (optional), we just need the jist of what this whole journal/journey is about.
The output should be strictly a string, without quotes.`

module.exports = {
    USER_NAME_MAX,
    PASSWORD_MIN,
    PASSWORD_MAX,
    LOGIN_LIFE_SECONDS,
    RATE_LIMITS,
    SOCKET_LIMIT_WINDOW_MS,
    SOCKET_LIMITS,
    USER_ABOUT_MAX,
    USER_DESCRIPTION_MAX,
    AGE_MIN,
    AGE_MAX,
    GENDERS,
    SAFE_DATA,
    PERSON_CARD_FIELDS,
    ALLOWED_UPDATES,
    PUBLIC_PROFILE_FIELDS,
    AUTHOR_CARD_FIELDS,
    USER_NAME_FIELDS,
    CHAT_USER_FIELDS,
    VISIBILITIES,
    JOURNAL_STATUSES,
    JOURNAL_SORTS,
    ENTRY_TYPES,
    FOLLOW_STATUSES,
    FOLLOW_DECISIONS,
    ENTRY_VISIBILITY_BY_JOURNAL,
    JOURNAL_TITLE_MAX,
    JOURNAL_ABOUT_MAX,
    JOURNAL_CATEGORY_MAX,
    CHAPTER_TITLE_MAX,
    MAX_CHAPTERS,
    PROGRESS_MIN,
    PROGRESS_MAX,
    ENTRY_TITLE_MAX,
    ENTRY_PREVIEW_MAX,
    ENTRY_BODY_MAX,
    ENTRY_MOOD_MAX,
    TAG_MAX_LENGTH,
    MAX_TAGS,
    WORDS_PER_MINUTE,
    COMMENT_TEXT_MAX,
    MESSAGE_TEXT_MAX,
    COVER_PATTERN,
    MAX_COVER_LENGTH,
    SUBSCRIPTION_PRICE,
    NOTIFICATION_TYPES,
    NOTIFICATION_FILTERS,
    NOTIFICATION_ACTORS_SHOWN,
    NOTIFICATION_EXCERPT_MAX,
    NOTIFICATION_COMMENT_PREVIEW_MAX,
    NOTIFICATION_TTL_SECONDS,
    DEFAULT_PAGE_LIMIT,
    MAX_PAGE_LIMIT,
    NAME_COLLATION,
    SEARCH_TEXT_MIN,
    SEARCH_TEXT_MAX,
    SEARCH_FILTERS,
    SUGGESTION_LIMIT,
    LIST_SEARCH_MAX,
    LIBRARY_JOURNAL_SORTS,
    BOOKMARK_SORTS,
    FOLDER_PREVIEW_COUNT,
    SUMMARY_RETRIES,
    REQUEST_TIMEOUT_MS,
    SUMMARY_TEXT_MAX,
    ENTRY_FIELDS,
    SUMMARY_QUERY
}