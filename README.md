# CampusLoop

**Share more. Spend less.** A student resource sharing and reuse platform built with **MongoDB + Express + React + Node.js**.

Main theme: SDG 12 — Responsible Consumption and Production. The application tracks actual completed borrowing cycles and donations, not estimated carbon savings.

## Start here: easiest way to try the project

1. Install Node.js 22 or newer and a code editor such as VS Code.
2. Extract this ZIP. Open the `campusloop` folder in your editor.
3. Open its terminal and run:

```sh
npm ci
npm run demo
```

4. Open **http://localhost:5173**.

The demo starts a **real MongoDB process** using `mongodb-memory-server`. On first use it downloads a platform-specific MongoDB binary, so internet access and a supported Windows/macOS/Linux environment are required. Despite the package name, this project's demo stores its records on disk in `.demo-data`. Stop with Ctrl+C. Sessions expire when the demo restarts because a fresh signing secret is generated, but your demo records remain.

Do not run two demo instances simultaneously. If another app uses port 4000 or 5173, stop it first. The demo uses well-known test accounts and is only for local learning.

| Role               | Email             | Password       |
| ------------------ | ----------------- | -------------- |
| Student / lender   | aarav@campus.test | CampusLoop123! |
| Student / borrower | meera@campus.test | CampusLoop123! |
| Admin              | admin@campus.test | CampusLoop123! |

Use two browser profiles or a normal window plus a private window to test both students at once. You can also register your own account.

## Features included

- Register, log in, log out; password hashing and HTTP-only session cookies.
- Student profile: name, department, year; email kept out of the public catalog.
- Student and admin roles; server-side authorization.
- Add, edit and remove listings; category, condition, department, lend/donate mode.
- Optional image upload: PNG, JPEG or WebP, maximum 2 MB; server decodes and resizes images.
- Search; category, department, listing type and availability filters.
- Borrow/donation requests, owner approval or rejection, and cancellation before handover.
- Atomic reservation: only one request can reserve an item.
- Six-digit pickup confirmation code, visible to the requester after approval.
- Borrower marks a return; owner confirms receipt before the item becomes available.
- Donation handover completes without a return.
- Dashboard with incoming and outgoing requests and personal listings.
- In-app due-date reminders for borrowed items due within two days or overdue.
- Need board, item-backed offers, and author-controlled resolve/reopen actions.
- Public reuse history without borrower identities.
- Reporting and admin moderation; removed listings keep their transaction history.
- Responsive layouts and keyboard-accessible dialogs.
- English/Marathi navigation, main catalog controls and selected headings. Forms, validation messages and other detailed content remain English; this is not a complete Marathi translation.

## Use your own MongoDB database

For your final project use MongoDB Community Server or a MongoDB Atlas connection string.

Copy `.env.example` to `.env` (Windows PowerShell: `Copy-Item .env.example .env`; macOS/Linux: `cp .env.example .env`). Set:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/campusloop
JWT_SECRET=put-a-unique-random-secret-here-at-least-32-characters
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
NODE_ENV=development
COLLEGE_EMAIL_DOMAIN=
```

Generate a secret with:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Paste the output into your local `.env`. Keep this file private. No real secrets are included in this download.

Then:

```sh
npm ci
npm run seed
npm run dev
```

`seed` is optional, creates only demonstration data, and safely skips a database that already has users. It is disabled when NODE_ENV is production. For a clean project database, skip seeding and register your own account.

To make a registered account an admin on your configured database:

```sh
npm run admin -- your-email@college.edu
```

An optional `COLLEGE_EMAIL_DOMAIN` restricts registration email addresses to that domain.

## Commands

| Command                  | Purpose                                                             |
| ------------------------ | ------------------------------------------------------------------- |
| `npm run demo`           | Start local MongoDB, seed demo data if empty, run React and Express |
| `npm run dev`            | Start React and Express using your `.env` database                  |
| `npm run build`          | Build React into `dist`                                             |
| `npm start`              | Run Express; serves both `/api` and the built React app             |
| `npm test`               | Run integration tests against a separate temporary MongoDB database |
| `npm run seed`           | Load sample accounts and listings into an empty database            |
| `npm run admin -- email` | Promote one registered user to admin                                |
| `npm run format`         | Format the source with Prettier                                     |

## Folder guide

```text
campusloop/
  client/
    src/main.jsx          React pages, forms and client API helper
    src/style.css         Responsive visual design
    index.html            Entry HTML
    vite.config.js        React build and development API proxy
  server/
    models.js             MongoDB/Mongoose schemas
    app.js                Express API, validation and permissions
    index.js              Database connection and server startup
    seed.js               Optional demo records
  scripts/
    dev.js                Development and local demo launcher
    create-admin.js       Admin bootstrap command
  tests/workflows.test.js  Integration tests using real MongoDB
  docs/LEARNING_GUIDE.md   MERN explanation, viva practice, demo script
  docs/CHATGPT_WORKFLOW.md How to work with ChatGPT 6 Astra
  docs/API.md             Routes and borrowing state transitions
  docs/VALIDATION.md      Verification results and known limits
```

## Hosting a real MERN deployment

This archive is a runnable project, **not an already hosted website**. It needs a Node.js server and MongoDB. A static-only host cannot run the Express backend.

1. Put the source in your own private Git repository, excluding `.env`, `.demo-data`, `.test-db`, `node_modules` and `dist`.
2. Set up a MongoDB database and its network access for your chosen Node host.
3. Configure production secrets in the host, not in source: MONGODB_URI, a strong JWT_SECRET, NODE_ENV=production, and CLIENT_ORIGIN equal to the exact HTTPS website origin.
4. Build with `npm ci && npm run build`. Start with `npm start`.
5. Serve frontend and backend under the same HTTPS origin. Express serves the compiled frontend. Secure cookies require HTTPS in production.
6. Register a real account and promote it using the admin script against the same database. Do not seed public demo accounts into a public deployment.
7. Review proxy/rate-limit configuration for your host. The project does not blindly trust forwarded IP headers. Add a host-specific trusted proxy configuration only after checking its documentation.

No paid hosting account, external database account or GitHub repository was created for you. Connect those services if you want assistance with the deployment step; never paste a database password in a public repository.

## Scope and practical limitations

CampusLoop supports private request chat, live in-app updates and saved items. Reminders recalculate when data loads. Public launch still needs operational monitoring, backups and testing under expected traffic.

### Photo storage

Local use stores processed WebP photos in MongoDB. To store new photos in Cloudinary, set all three private server variables from your Cloudinary account in the existing ignored `.env` file or hosting secret settings.

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

Restart the server. Upload a test photo, check that the new asset appears under `campusloop/` in the provider account and confirm that the photo loads after refreshing the page. Use only images intended for public display. Replacing a managed photo triggers a best-effort deletion of its previous cloud asset. Soft-deleted listings retain their assets for moderation. Existing database photos stay in place. Keep the same cloud account connected while its links are in use. Leaving all three fields blank keeps new images in the database.

The public catalog is intended for one college installation. A multi-college deployment needs campus identity and tenant isolation. Students should not put phone numbers, private addresses or sensitive information in public listings or need posts.

## Email authentication

Local registration and sign-in work without SMTP. Production startup requires SMTP settings. See [Email setup](docs/EMAIL_SETUP.md) for welcome messages and password reset.

### Checking image uploads

Run `node scripts/check-uploads.js` for the local database check. Run `node scripts/check-uploads.js --cloud` to use the configured Cloudinary account. Both checks use a temporary MongoDB database and generated images. The live check uses provider resources, retrieves each image with and without an explicit WebP preference, and removes the test assets. It sends no email and does not use student accounts.

## Administration and release checks

The Admin page shows counts of students, published listings and open reports. Review the listing before choosing a decision. Internal notes and reviewer names are restricted to admins. Removing a listing closes related reports and pending requests. Active returns remain available. History shows the latest listing title, not a frozen copy of the listing.

The Render blueprint uses one web service for the UI and API. The service takes its origin from RENDER_EXTERNAL_URL unless CLIENT_ORIGIN is set. Use a dedicated production MongoDB database and restrict access to the service network. Supply MONGODB_URI, MAIL_FROM, BREVO_API_KEY and the three Cloudinary settings privately. Brevo HTTPS uses an API key separate from SMTP credentials. Never copy the demo database to production.

Before assigning admin access, verify the intended owner controls the mailbox by completing password recovery on the production site. Registration alone does not prove ownership. Run the admin script only against the intended database. Confirm that a standard student cannot view the admin queue.

Build and test before each manual release. The checks workflow includes a production startup check with an isolated database. After deployment verify /api/health, HTTPS cookies, sign-in, password recovery, photo upload, chat, report handling and a complete borrowing cycle with controlled accounts. Check rate limits from separate networks before student rollout. Enable TRUST_PROXY_HOPS=1 only after confirming a single trusted proxy. Keep automatic deployment off until checks pass.
