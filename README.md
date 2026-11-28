# NextStep

NextStep turns recruitment emails into editable internship application drafts. It also tracks manual applications, records status changes, prioritizes upcoming deadlines, finds interview resources, and emails a checklist after confirmation.

## Review locally

Run these commands from the existing project checkout with Node 24 and npm 11.6 or newer.

```sh
npm ci
npx playwright install chromium
npm test
npm run build:local
npm run demo:local
```

Open `http://127.0.0.1:5191/demo`. The demo has fictional applications and a fictional recruitment email under **Try email import**. You can edit and save the prepared draft, change its status, and open its timeline by selecting the company or role. Demo edits last for the page session. The demo makes no paid calls.

Use `CHROMIUM_PATH` to select a system Chromium and `DEEPSPACE_PORT` to override the local port. The test fixture runs the real Worker and SQLite-backed RecordRoom with an ephemeral JWT issuer and local provider responses. Production DeepSpace credentials are needed for live sign-in and provider calls. This revision is for review and has been built locally.

## How the code fits together

| Where to start | What to explain |
| --- | --- |
| `worker.ts`, `src/interntrack/scope.ts`, and `schema.ts` | Native DeepSpace auth verifies the caller. The Worker chooses a separate RecordRoom from the verified JWT subject. Clients subscribe to a fixed account route, and collection permissions allow reading only owned records. Direct client writes are disabled. |
| `account-room.ts` and `model.ts` | The server validates mutations and serializes duplicate checks with the write. Company, role, and requisition IDs are normalized. Distinct explicit requisitions can coexist. When either ID is missing, matching company and role are considered a duplicate. |
| `model.ts` and `Dashboard.tsx` | Stage and history are written together in one record mutation. Editing other fields or repeating a save adds no stage event. Older rows start with their current stage as the first known point. The latest 200 events remain visible, and submission and response evidence survive truncation. |
| `extraction.ts` and `ImportEmail.tsx` | The model gets the pasted email as untrusted data and has no tools. A strict schema checks its draft. A separate parser accepts a date only if a verbatim deadline excerpt independently supports it. The user can revise every field before the normal save action. |
| `integration-cache.ts` and `integration-access.ts` | Private, bounded cache entries use hashes of requests. A short reservation prevents concurrent duplicate calls. Successful extracts are reused for 10 minutes and research for one hour. An extract cache entry contains the validated fields and supporting excerpt. The original email is never saved by the app. Per-account and app-wide daily quotas apply to provider calls. |
| `research.ts` and `digest.ts` | Research reads only the selected owned record and sends company and role to Exa. The digest obtains the recipient from the verified DeepSpace session, previews the exact text, and consumes a one-time confirmation before requesting delivery. |

The dashboard counts current stages. Response rate is the share of submitted applications that have ever reached assessment, interview, offer, or rejection. The awaiting count excludes withdrawn applications. These metrics reflect stages recorded in NextStep, including those entered manually.

The main tradeoff is conservative automation. Ambiguous or relative deadlines stay blank, drafts require review, and prior statuses cannot be reconstructed for older records. The app tracks calendar dates without assuming a time of day.

## Integration contracts and review status

The installed DeepSpace 0.44.2 CLI was used to inspect every endpoint with `deepspace integrations info <endpoint> --json`.

| Endpoint | Contract used or inspected |
| --- | --- |
| `openai/chat-completion` | Uses `messages`, `model`, and `max_tokens`. The catalog publishes no output schema. The adapter validates the completion content and draft locally. |
| `exa/search` | Uses `query`, `numResults`, and `contents`. The published output contains `results`. The adapter filters links to unique HTTP(S) sources. |
| `email/send` | Uses `from`, `to`, `subject`, and `text`. The app checks the DeepSpace result envelope and supplies the sender from the app slug. |
| `google/gmail-search`, `google/gmail-get` | The catalog describes search query, pagination, message ID, and retrieval format. The catalog publishes no output schemas. Gmail import is deferred. It would require user-authorized OAuth and explicit selection of a message before extraction. |
| `google/calendar-create-event` | The catalog describes the calendar, title, start, end, and all-day setting. The catalog publishes no output schema. Calendar creation is deferred. It would require user-authorized OAuth, review of the event fields, and explicit confirmation before creating the event. |

The local tests cover cross-account isolation, persistent timelines, duplicate races, review-before-save, unsupported deadlines, repeat-call suppression, safe search links, confirmed digest delivery requests, recipient checks, replay rejection, and quotas. Live DeepSpace sign-in, provider requests, and inbox delivery remain unverified. There has been no deployment of NextStep.

[DeepSpace server actions](https://docs.deep.space/guides/server-actions) · [DeepSpace managed integrations](https://docs.deep.space/guides/external-apis)
