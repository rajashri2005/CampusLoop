# Daily-use readiness

## Current scope

Registration is open to everyone when COLLEGE_EMAIL_DOMAIN is empty. All users share one community; this is not a verified college directory or an isolated multi-college service.

Notifications are stored in MongoDB. The inbox shows the latest 100 updates, with unread counts and individual/all-read actions. Request creation and status transitions, competing-request rejection, and need-board offers produce notifications. Due-soon and overdue reminders are generated when the inbox refreshes, once per loan and reminder phase.

Authenticated browsers receive content-free server-sent events and retrieve current data through authenticated endpoints. Reconnection refreshes missed state. Visible tabs also refresh every minute. Closed browsers do not receive push notifications or emails. Streams use a single server process; multiple instances would require a shared event transport.

## College demonstration

1. Run npm run demo and open http://localhost:5173.
2. Sign in as aarav@campus.test in one browser and meera@campus.test in another browser profile. Demo password: CampusLoop123!
3. Request an available item belonging to the other student.
4. Observe the owner's notification badge and dashboard update without refreshing.
5. Approve, check the requester's notification and pickup code, then confirm handover with that code.
6. Request a return and confirm receipt as the owner. The item becomes available again.
7. Check notification read states, then sign out. Demo data persists locally.

## Before public daily use

- Provision a persistent MongoDB database and an HTTPS Node hosting environment. Configure MONGODB_URI, JWT_SECRET, NODE_ENV=production, and CLIENT_ORIGIN. Keep COLLEGE_EMAIL_DOMAIN empty for open registration.
- Build with npm ci and npm run build; launch with npm start. Do not deploy the demo launcher or publicly seed the known demo passwords.
- Configure and test backups, restore procedures, monitoring, and host-specific proxy settings. Verify streaming is not buffered by the hosting proxy.
- Add account recovery and email ownership verification with an actual email provider before relying on self-service account support.
- Establish moderation ownership and student support. Conduct a pilot with real students and test keyboard, mobile, network-loss, and concurrent-user behavior.
- Improve catalog pagination, image storage, and notification delivery reliability before scaling beyond a small pilot. Notification writes and workflow writes are currently separate database operations; they are not an atomic delivery guarantee.

This document records implementation limits. Passing automated tests is not a guarantee that every browser, hosting configuration, or real-world workflow has been tested.
