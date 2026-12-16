# API and data model

The browser uses same-origin `/api` requests. Vite proxies them to Express on port 4000 during development. After `npm run build`, Express serves the frontend and API together. JSON request bodies are validated with Zod.

## Routes

| Method      | Route                                   | Access / purpose                                                                            |
| ----------- | --------------------------------------- | ------------------------------------------------------------------------------------------- |
| GET         | /api/health                             | Health response                                                                             |
| POST        | /api/auth/register                      | Register student; no client-controlled admin role                                           |
| POST        | /api/auth/login                         | Set HTTP-only session cookie                                                                |
| POST        | /api/auth/logout                        | Clear session cookie                                                                        |
| GET / PATCH | /api/me                                 | Read/update signed-in student's profile                                                     |
| GET         | /api/items                              | Public catalog; optional q, category, department, mode, available; mine=true requires login |
| POST        | /api/items                              | Create an owned listing                                                                     |
| PATCH       | /api/items/:id                          | Owner edits only when no open requests exist                                                |
| DELETE      | /api/items/:id                          | Owner soft-removes; active loans block deletion                                             |
| GET         | /api/stats                              | Count visible listings, available listings, completed reuses and donations                  |
| POST        | /api/items/:id/requests                 | Request another student's available item                                                    |
| GET         | /api/requests                           | Only requests the signed-in student owns or made                                            |
| POST        | /api/items/:id/requests/:loanId/:action | Apply a permitted state transition                                                          |
| GET / POST  | /api/needs                              | Browse needs / post a need                                                                  |
| POST        | /api/needs/:id/offers                   | Offer your own available item                                                               |
| PATCH       | /api/needs/:id                          | Author resolves or reopens a need                                                           |
| POST        | /api/reports                            | Report a listing                                                                            |
| GET         | /api/admin/reports                      | Admin reviews reports                                                                       |
| PATCH       | /api/admin/reports/:id                  | Admin dismisses or removes listing                                                          |

## Request state machine

| Action         | Actor                      | From               | To                                       |
| -------------- | -------------------------- | ------------------ | ---------------------------------------- |
| approve        | Owner                      | pending            | approved; item reserved                  |
| reject         | Owner                      | pending            | rejected                                 |
| cancel         | Owner or requester         | pending / approved | cancelled; approved reservation released |
| handover       | Owner, with requester code | approved           | borrowed (loan) / donated (donation)     |
| return         | Borrower                   | borrowed           | return-requested                         |
| confirm-return | Owner                      | return-requested   | returned; visible item available again   |

Approval rejects other pending requests. A requester can try again later if the item becomes available. Removing an item rejects pending requests. Admin removal does not erase active loans, which can still complete; it does not make the item visible again on return.

## Documents

- **User:** name, email, password hash, department, year, role.
- **Item:** owner reference, title, description, category, department, condition, mode, image, available, removed, embedded loan requests.
- **Loan (embedded):** borrower reference, status, message, dueDate, pickupCode, completedAt, timestamps.
- **Need:** owner reference, title, description, category, resolved, offers referencing owners and items.
- **Report:** reporter reference, item reference, reason, status.

Embedding loans allows single-document atomic reservation without requiring a MongoDB replica set or multi-document transaction. For large workloads, move transactions to a separate collection with an appropriate reservation strategy. Current browse responses have a finite record cap; they do not implement full pagination.

## Email authentication routes

- POST /api/auth/register: creates a student account and sets the session cookie immediately.
- POST /api/auth/forgot-password: email; generic response.
- POST /api/auth/reset-password: token, password; consumes the 30-minute reset link and invalidates previous sessions.
- Session tokens include a version checked against the user record.

All auth endpoints share an IP rate limit. Recovery tokens are random, stored only as SHA-256 hashes, and consumed atomically. Email links use the configured CLIENT_ORIGIN, never the request Host header. See EMAIL_SETUP.md for setup and migration behavior.

## Student features

- PATCH /api/me accepts an optional photo (JPEG, PNG or WebP data URL). An empty string clears a field. The server resizes photos to fit 192 × 192 pixels. Photos appear on public listings.
- GET /api/wishlist returns the signed-in student's saved listings, newest first. POST and DELETE /api/wishlist/:id save and unsave a listing. Saving does not reserve an item.
- GET /api/requests/:id/messages returns the latest 50 messages in chronological order. Use ?before=<oldest message ID> for earlier messages. Only the owner and the requester can access this thread.
- POST /api/requests/:id/messages takes text (1–1000 characters) and clientId (a UUID reused on retry). The recipient gets a notification without message contents. Closed exchanges are read-only.

## Moderation

GET /api/admin/summary returns student, published listing and open report counts. GET /api/admin/reports includes reviewer name, decision date and private note for reviewed reports. PATCH /api/admin/reports/:id accepts action (dismiss or remove) and an optional note up to 400 characters. Closed reports return 409 on another decision. All three endpoints require an admin session. GET /api/health returns 503 if MongoDB is unavailable.
