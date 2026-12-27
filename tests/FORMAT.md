# How the test sections are written

`API_Test.md` (in the folder above Barta-API) is the plan. Each of its 44 sections is one file in `tests/sections`,
named `NN-short-name.json` (NN is the section number with two digits). Jest runs the files in name order and the steps in file order.
Every step uses what the earlier steps created. All sections share one set of saved values and one set of logins.

Run `npm run test:check` after you edit a file. It checks the shape and that every placeholder is saved before it is used. It does not call the API.

## A section file

```json
{ "section": 5, "title": "Alice and Carol become friends", "steps": [ ...steps... ] }
```

## A request step (the usual step)

```json
{
  "step": "2",
  "title": "Carol accepts Alice's friend request",
  "as": "Carol",
  "method": "PATCH",
  "path": "/api/requests/<ALICE_ID>/accepted",
  "body": { "any": "json" },
  "expect": { "status": 200, "message": "Connection request accepted!" },
  "save": { "SOME_ID": "data._id" },
  "storeCookieAs": "Carol",
  "note": "free text, never checked"
}
```

| Key | Meaning |
|---|---|
| `step` | The step number from `API_Test.md`, as a string: `"2"`, `"6b"`. Unique inside the file. A table row or a "Then send ..." in the document becomes its own step, numbered `"3a"`, `"3b"`, ... |
| `title` | Short, readable. |
| `as` | `Logged out` (no cookie) or a role that logged in earlier: `Alice`, `Bob`, `Carol`, `Dave`, `Tina`, ... |
| `method`, `path` | `path` starts with `/api` and includes the query string, for example `/api/connections/received?page=1&limit=10`. The base URL is added by the runner. |
| `body` | A JSON value, sent as JSON. Leave it out when the document says `Body: Empty`. |
| `rawBody` | A string sent as it is, for a body that is not valid JSON. |
| `headers` | Extra request headers. |
| `cookie` | A `Cookie` header sent instead of the role's own, for example `"token=abc.def.ghi"` or `"token=<TINA_TOKEN>"`. |
| `expect` | See below. |
| `save` | `{ "NAME": "data._id" }` reads a value from the response body for later steps. `NAME` is UPPER_CASE. A step that fails to find the path fails. |
| `storeCookieAs` | Keeps the `token` cookie from this response as the login of that role. A response that clears the cookie (logout, deleted account) removes that login. |
| `saveToken` | `"TINA_TOKEN"` saves the token value from this response, so a later step can use it as `<TINA_TOKEN>` after the login is gone. |
| `skip` | `"reason"`. The step depends on a known bug in the document ("Skip for now"). It is listed but not run. |
| `timeoutMs` | Only for a step that is slower than 90 seconds. |

### Placeholders

Anything in `<UPPER_CASE>` inside a `path`, `body`, `cookie` or an expected value is replaced with a saved value.
Text such as `<entry title>` (lower case) is not a placeholder.

| Placeholder | Value |
|---|---|
| `<MISSING_ID>` | `64b000000000000000000000` |
| `<BAD_ID>` | `not-an-id` |
| `<RUN>` | A number that is different on every run. Put it in every email. |
| `<NAME>` | The value saved by an earlier step. A string that is only one placeholder keeps its type, so a saved number stays a number. |
| `<NAME+1>`, `<NAME-1>` | A saved number plus or minus a number. |
| `<NAME_UPPER>` | The saved id with its letters in capitals (section 42). Made from `<NAME>`. |
| `{{repeat:a:61}}` | 61 letters `a`, for "too long" cases. |

### Emails

Every account the tests create uses an email that contains `.api.test.<RUN>@`, for example `tina.api.test.<RUN>@example.com`.
That is how the cleanup finds the accounts, and everything they own, after the run. A step that creates an account (status `201`) without it fails `npm run test:check`.
An email that is only used in a request that is refused (bad email, weak password) can be anything.

### `expect`

Every key is optional, but a request step needs `status` or `statusIn`. A path such as `data.title` reads the response body. `data.0._id` reads an item of a list.

| Key | Checks |
|---|---|
| `status` | The status code is this number. |
| `statusIn` | The status code is one of these, for a step whose result can differ: `[200, 404]`. |
| `message` | `body.message` is exactly this text. |
| `messageMatches` | `body.message` matches this regular expression. |
| `json` | `{ "data.title": "Hello", "pagination.page": 1 }`. Each path holds exactly this value. A value can be an object or a list. Use `null` for null. |
| `exists` | `["data._id"]`. Each path is present and not null. |
| `absent` | `["data.aiSummary"]`. Each path is missing or null. |
| `type` | `{ "data.aiSummary": "string" }`. One of `string`, `number`, `boolean`, `array`, `object`, `null`. |
| `matches` | `{ "data.createdAt": "^\\d{4}-" }`. The value matches the regular expression. |
| `min`, `max` | `{ "data.likeCount": 0 }`. The number is at least, or at most, this. |
| `length` | `{ "data": 3 }`. The list has exactly this many items. |
| `minLength`, `maxLength` | The list has at least, or at most, this many items. |
| `has` | `{ "data": { "_id": "<BOB_ID>" } }`. The list has an item where every named path holds this value. For two items, give a list: `{ "data": [ {"_id":"<A>"}, {"_id":"<B>"} ] }`. |
| `hasNo` | The same shape. The list has no such item. Use it for "is not listed". |

All values in `expect` can use placeholders.

## Several requests at the same moment

```json
{
  "step": "1",
  "title": "Bob likes the same entry twice at once",
  "requests": [
    { "as": "Bob", "method": "POST", "path": "/api/entries/<PUBLIC_ENTRY_ID>/like" },
    { "as": "Bob", "method": "POST", "path": "/api/entries/<PUBLIC_ENTRY_ID>/like" }
  ],
  "expect": { "statusesAnyOrder": [201, 409] }
}
```

`expect.statusesAnyOrder` is the list of all the statuses, in any order. A request can also carry its own `expect` (for example `{ "statusIn": [201, 404] }`).
Nothing is saved from these. Use a normal step after them to read the result.

## A step on the database

For what no route can do or show. Use it only when the document says so.

```json
{ "step": "4", "title": "Insert Bob's subscription", "db": { "model": "Subscription", "op": "insert", "doc": { "subscriberId": "<BOB_ID>", "authorId": "<ALICE_ID>" } } }
```

`model`: `User`, `Journal`, `Entry`, `Comment`, `Like`, `Bookmark`, `Follow`, `Subscription`, `Connection`, `BlockList`, `Chat`, `Notification`.

| `op` | Needs | Result to check |
|---|---|---|
| `insert` | `doc` | `{ "data": <the saved row> }` |
| `count` | `filter` | `{ "count": 0 }` |
| `find` | `filter` | `{ "data": <first row or null> }` |
| `findAll` | `filter` | `{ "data": [rows] }` |
| `update` | `filter`, `update` (for example `{ "$set": {...} }`) | `{ "modified": 1 }` |
| `delete` | `filter` | `{ "deleted": 1 }` |

Ids can be written as text, the model casts them. `expect` and `save` read the result, so `"expect": { "json": { "count": 0 } }` and `"save": { "X": "data._id" }`. A database step has no `status`.

## A Socket.IO step

Clients stay connected between steps, by name.

```json
{
  "step": "3",
  "title": "Carol subscribes to Alice's presence",
  "socket": {
    "actions": [
      { "connect": "carol", "as": "Carol" },
      { "emit": "carol", "event": "joinRoom" },
      { "emit": "carol", "event": "presence:subscribe", "data": { "userIds": ["<ALICE_ID>"] } }
    ],
    "expect": [
      { "client": "carol", "event": "presence:initial", "match": { "uid": "<ALICE_ID>" }, "json": { "status": true } }
    ]
  }
}
```

Actions run in order:

| Action | Meaning |
|---|---|
| `{ "connect": "name", "as": "Carol" }` | Opens a client named `name` with Carol's login cookie. `as: "Logged out"` sends no cookie. `cookie` sends that cookie instead. |
| `{ "connect": "name", "as": "Logged out", "expectRefused": "EMPTY_TOKEN" }` | The connection must be refused with this error: `EMPTY_TOKEN`, `INVALID_TOKEN`, `INVALID_CREDENTIAL`. |
| `{ "emit": "name", "event": "sendMessage", "data": {...} }` | Sends an event. `data` is optional. |
| `{ "request": { "as": "Alice", "method": "POST", "path": "/api/blocks/<CAROL_ID>", "expect": { "status": 200 } } }` | A normal request in the middle of the step, so the events it causes reach the connected clients. It takes the same keys as a request step (`body`, `expect`, `save`, `storeCookieAs`, ...). `expect` is required. Add `"waitMs": 400` on the action to pause after it, when the API writes the result in the background. |
| `{ "disconnect": "name" }` | Closes the client. |
| `{ "wait": 500 }` | Waits that many milliseconds. |

`expect` lists events that must arrive after the step started (or must not, with `"none": true`):

| Key | Meaning |
|---|---|
| `client`, `event` | The client that receives it, and the event name. |
| `match` | Picks which event counts: `{ "uid": "<ALICE_ID>" }`. The first event with this name whose data holds these values. |
| `none` | `true`: no such event may arrive. The step waits about 0.7 seconds, then looks. |
| `json`, `exists`, `type`, ... | The same checks as a request `expect`, on the event data (paths start inside the data, not with `data.`). |
| `save` | `{ "CHAT_ID": "chatId" }` reads from the event data. |
| `timeoutMs` | How long a wanted event may take. Default 4000. |

When the server closes a client, the step sees the event `disconnect` with `{ "reason": "io server disconnect" }`. That client can only send again after a new `connect`.

A client that is still connected at the end is closed by the runner. The socket steps need the package `socket.io-client`.

## Rules for writing steps

- Follow `API_Test.md` for the order, the request, and the expected result. Use the same placeholder names that the document uses ("Save ... as `<X>`").
- Step numbers match the document. Extra steps made from a table or a "Then send" use `"3a"`, `"3b"`.
- Use exact `message` text from the document when it gives one. Do not invent a text.
- When the document says "Bob is listed", use `has`. When it says "is not listed", use `hasNo`.
- The AI summary text is not fixed. Check its type, not its words.
- Leave a step out only when it cannot be tested through these four kinds of step. Say so in the section file's top-level `"notes"` list.
