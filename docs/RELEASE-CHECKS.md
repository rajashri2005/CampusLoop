# CampusLoop release checks

Run npm ci, npm run build, npm test and node scripts/check-production.js with Node 22.19 or later. Run npm audit before deployment. Do not use a live database as a test fixture.

## Capacity

Run node scripts/check-capacity.js and node scripts/check-capacity.js --cold on an idle development computer. Both commands create a temporary local MongoDB server, 600 synthetic users and 600 listings. Each student holds an event stream and reads eight endpoints, including a check of their own items. The cold variant skips warming dashboard connections. It still opens event streams gradually. These tests use signed test sessions, not password hashing or real login traffic. They do not model uploads, sustained writes or a production hosting network.

The last local cold run completed 800, 4000 and 4800 reads at 100, 500 and 600 sessions respectively. There were 168 read retries at 500 and none at the other levels. Request p95 was 916, 4145 and 4437 ms. The 600-session read phase required 7224 MongoDB commands in about 20 seconds. That demand exceeds the free Atlas tier's 100 operations per second. Do not infer public capacity from local results.

Before a college-wide launch, measure representative session arrivals, shared campus Wi-Fi sign-ins, file uploads, writes and notification delivery on an authorized staging service with the same resource limits. Review 429 and 5xx responses, timeouts, memory, latency and database throttling. Roll back in Render if health checks or core exchanges fail. Keep the rollout limited until the target is demonstrated.

## Recovery

Install MongoDB Database Tools on PATH. Run node scripts/check-restore.js to back up all six synthetic collections, restore them under a fresh database name, and compare documents and indexes. This test never reads production credentials. Keep real backups encrypted outside Git. Verify restore into a separate database before considering a production recovery. Never restore over a live database during a drill. Cloudinary images require separate protection as MongoDB contains only their URLs.

## Security boundaries

Only public, unfiltered listings, statistics and needs share cached results, for up to five seconds. Private routes reload account permissions and session versions. Notification recipients receive a content-free change event. Other students see unrelated changes on refresh, tab focus or periodic synchronization. Registration is open and does not prove college affiliation. The IP-based login and recovery limits still apply to students behind shared networks.
