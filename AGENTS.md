# Agent Guide

## Project

CampusLoop is a MERN student resource-sharing app. The client is a Vite React app in `client/`; the Express API and Mongoose models are in `server/`. The main UI is in `client/src/main.jsx` and its styles are in `client/src/style.css`. API routes and workflow logic live in `server/app.js`; schemas live in `server/models.js`.

## Setup and checks

- Use Node.js 22 or newer.
- Install dependencies with `npm ci`.
- Run `npm run build` for a production client build.
- Run `npm test` for integration tests. Tests use `mongodb-memory-server` and may need internet access to download its MongoDB binary on first run.
- `npm run demo` starts a local demo with a temporary signing secret and data stored in `.demo-data`. Do not run multiple demo instances at once.
- For a configured MongoDB database, use `npm run dev`; see `.env.example` and `README.md` first.

## Change guidance

- Keep changes focused and follow the existing JavaScript and Prettier style.
- Preserve server-side validation, authorization, reservation atomicity, and the borrowing/donation state transitions when changing API behavior. Update or add workflow tests in `tests/workflows.test.js` for behavior changes.
- Keep credentials and real user data out of source control. Never expose session secrets, private account data, pickup codes, or borrower identities in public responses.
- Treat `.demo-data`, `.test-db`, `node_modules`, build output, and local `.env` files as generated or private data; do not inspect or modify them unless the task specifically requires it.
- Consult `README.md` for setup and `docs/API.md` for route and state-transition details before changing those areas.