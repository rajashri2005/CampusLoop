# Validation record — 28 October 2026

## Completed

- Dependencies installed and locked with package-lock.json.
- React production build passed.
- Demo startup smoke check passed: real MongoDB, six seed listings, Express, Vite, API proxy and app HTML.
- Eight integration tests passed against a real temporary MongoDB 7.0.24 instance:
  1. Full lending lifecycle, private pickup codes and reuse history.
  2. Concurrent approvals cannot double-book an item.
  3. Authentication, ownership, duplicate requests and admin permissions.
  4. Cancellation releases a reservation; active loan blocks editing/removal.
  5. Donation completes without a return and updates donation count.
  6. Need offers check ownership, duplicates and author-only resolution.
  7. Moderation hides a listing while preserving the active return workflow.
  8. Input validation, origin protection, role escalation prevention, logout and invalid images.

## Verification boundaries

The managed browser preview could not run the MongoDB-backed app in its separate runtime. Browser interaction and visual QA therefore remain unverified. Run the demonstration in LEARNING_GUIDE.md on your computer, including narrow mobile width, image upload, login/logout and the complete two-account flow.

This project has not been deployed to a public host or connected to your own MongoDB account. The code is intended as a college-project starting implementation, not a certified production system. Dependency installation and a successful build do not imply a security audit.
