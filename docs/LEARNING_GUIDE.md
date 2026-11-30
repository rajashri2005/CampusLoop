# Understand CampusLoop before presenting it

## Your project in one sentence

CampusLoop lets college students lend, borrow and donate useful resources, reducing unnecessary purchases and encouraging reuse under SDG 12.

## Learn it in this order

1. **Use the app first.** Follow the two-account demonstration below.
2. **React:** read `client/src/main.jsx`. Start with `api`, `App`, `ItemForm` and `AuthForm`. Identify state, props, effects, forms and conditional rendering.
3. **Database:** read `server/models.js`. A User owns Items. Each Item embeds its loan requests. A Need stores offers linked to Items. A Report links a reporter to an Item.
4. **Express:** read the authentication routes, then listing routes, then request transitions in `server/app.js`.
5. **Node:** read `server/index.js` to see connection, listen and graceful shutdown.
6. **Tests:** trace the first integration test and predict each response before running it.

## What each MERN letter does

| Technology | CampusLoop example                                             |
| ---------- | -------------------------------------------------------------- |
| MongoDB    | Saves the calculator, its owner and its borrowing requests     |
| Express    | Receives `POST /api/items/:id/requests` and checks the request |
| React      | Shows the calculator card, form and pending status             |
| Node.js    | Runs the Express server and communicates with MongoDB          |

## Trace a borrow request

1. React displays a form for the return date and message.
2. The student submits it. React calls `fetch` through `api()`.
3. The browser includes the HTTP-only session cookie automatically.
4. Authentication verifies the signed JWT and loads the current user from MongoDB.
5. Zod validates the data. The route checks the date, availability and ownership.
6. MongoDB atomically appends the request only if there is no duplicate open request.
7. The API returns success. React refreshes the dashboard.

The frontend hides irrelevant actions, but **the server makes the final permission decision**. Hiding a button alone does not protect an API.

## Why approvals use a conditional database update

Suppose two requests are approved at almost the same time. A normal read-then-save implementation can accidentally approve both. CampusLoop updates the item only if `available` is still true and the selected request is still pending. MongoDB changes the availability and the selected request in one document update. Only one competing approval can succeed.

Pending requests are rejected after a successful reservation. Returned items become available only after the owner confirms receipt. The tests exercise this race and the valid/invalid transitions.

## Pickup codes

The requester sees a random six-digit code after approval. At physical pickup, they show it to the owner. The owner submits it to confirm handover. Public item responses and the owner's request list omit the code. A code confirms coordination; it is not government identity verification.

## Demonstration for your teacher

1. Open the app and explain the SDG 12 reuse problem.
2. Sign in as Aarav. Show the sample calculator/book listings and create a new listing.
3. Open an incognito window and sign in as Meera.
4. Search for the new item, request it, and choose a return date.
5. Back in Aarav's dashboard, approve the request.
6. Show Meera's pickup code. Enter it in Aarav's handover dialog.
7. As Meera, mark the item returned. As Aarav, confirm receipt.
8. Show the availability and reuse count updating.
9. Post a need as Meera; offer an owned listing as Aarav. Open the offered item and request it through the normal process.
10. Report a listing and review it using the admin account.

## Viva questions

**Why MERN?** JavaScript is used for the frontend and backend, and MongoDB stores document-shaped data that fits the project.

**What is CRUD?** Create a listing, read/search listings, update your listing, and remove it from the catalog.

**What is middleware?** Code that runs before a route handler, such as authentication, rate limiting or JSON parsing.

**Authentication vs authorization?** Authentication checks who is signed in. Authorization checks whether that person can perform the action.

**Why hash passwords?** To avoid storing readable passwords. bcrypt verifies a candidate password against a salted hash.

**Why HTTP-only cookies?** JavaScript cannot directly read the session token. The browser sends it with same-origin requests. SameSite and origin checks add cross-site protections.

**What is an ObjectId?** MongoDB's document identifier, used to relate users, items, needs and reports.

**What is `populate`?** Mongoose replaces referenced IDs with selected fields from related records, such as an owner's name.

**What is an atomic operation?** A database change that completes as one indivisible operation. The item approval updates reservation and loan status together.

**Why keep deleted listings?** Soft removal hides them from the catalog while retaining the transaction history and allowing outstanding returns to finish.

**Why are forms validated twice?** Browser checks help users correct mistakes. Backend checks remain necessary because API requests can bypass the UI.

**What is React state?** Data that changes what the interface renders, such as the selected category or current user.

**Why does a useEffect load data?** Fetching is an external side effect that should happen after rendering, when the relevant dependency changes.

**What makes the project distinctive?** The campus need board, offers linked to real inventory, confirmed returns and actual item reuse history.

## Practice changes you can make yourself

- Add a new category consistently in the client and server validation lists.
- Add a filter for condition and explain whether it runs on the client or server.
- Add a “pickup location” field across schema, validation, form and display.
- Extend Marathi translation to the remaining forms and error messages.
- Explain why optimistic UI is less suitable for approval than waiting for a confirmed server response.

Do one change at a time and run `npm test` and `npm run build` after each meaningful change.
