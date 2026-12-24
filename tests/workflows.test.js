import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { createApp } from "../server/app.js";
import { User, Item, Need, Report, Notification, Message } from "../server/models.js";
import { dueReminders } from "../server/notifications.js";
const mail = [];
let mongo, app, owner, borrower, other, admin, item;
const listing = {
  title: "Scientific calculator",
  description: "For campus borrowing.",
  category: "Calculators",
  department: "IT",
  condition: "Good",
  mode: "lend",
};
const dueDate = new Date(Date.now() + 7 * 86400000).toISOString();
async function register(name, role) {
  const agent = request.agent(app);
  const r = await agent.post("/api/auth/register").send({
    name,
    email: name + "@campus.test",
    password: "TestPassword123!",
    department: "IT",
    year: 3,
  });
  assert.equal(r.status, 201, r.text);
  if (role) await User.updateOne({ email: name + "@campus.test" }, { role });
  assert.equal(
    (
      await agent
        .post("/api/auth/login")
        .send({ email: name + "@campus.test", password: "TestPassword123!" })
    ).status,
    200,
  );
  return agent;
}
async function makeRequest(agent = borrower) {
  const r = await agent
    .post(`/api/items/${item._id}/requests`)
    .send({ dueDate, message: "For my practical" });
  assert.equal(r.status, 201, r.text);
  const list = await agent.get("/api/requests");
  return list.body.find((l) => l.itemId === item._id);
}
const step = (agent, id, action, body = {}) =>
  agent.post(`/api/items/${item._id}/requests/${id}/${action}`).send(body);
before(async () => {
  mongo = await MongoMemoryServer.create({
    instance: { args: process.platform === "win32" ? [] : ["--nounixsocket"] },
  });
  await mongoose.connect(mongo.getUri());
  app = createApp({
    secret: "test-secret-with-at-least-thirty-two-characters",
    rateLimits: false,
    sendMail: async (message) => {
      mail.push(message);
    },
  });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}), Message.deleteMany({}),
    Item.deleteMany({}),
    Need.deleteMany({}),
    Report.deleteMany({}),
    Notification.deleteMany({}),
  ]);
  owner = await register("owner");
  borrower = await register("borrower");
  other = await register("other");
  admin = await register("admin", "admin");
  const r = await owner.post("/api/items").send(listing);
  assert.equal(r.status, 201, r.text);
  item = r.body;
});
test("Complete lending lifecycle, private codes, history, reminders data", async () => {
  const loan = await makeRequest();
  assert.equal((await step(owner, loan._id, "approve")).status, 200);
  const publicItems = await request(app).get("/api/items");
  assert.equal(publicItems.body[0].loans, undefined);
  assert.equal(publicItems.body[0].available, false);
  const own = await owner.get("/api/requests");
  assert.equal(own.body[0].pickupCode, undefined);
  const mine = await borrower.get("/api/requests");
  assert.match(mine.body[0].pickupCode, /^\d{6}$/);
  assert.equal(
    (await step(owner, loan._id, "handover", { code: "wrong" })).status,
    400,
  );
  assert.equal(
    (await step(owner, loan._id, "handover", { code: mine.body[0].pickupCode }))
      .status,
    200,
  );
  assert.equal((await step(owner, loan._id, "confirm-return")).status, 409);
  assert.equal((await step(borrower, loan._id, "return")).status, 200);
  assert.equal((await step(owner, loan._id, "confirm-return")).status, 200);
  const result = await request(app).get("/api/items");
  assert.equal(result.body[0].available, true);
  assert.equal(result.body[0].reuseCount, 1);
  assert.equal(result.body[0].history.length, 1);
  assert.equal((await step(owner, loan._id, "confirm-return")).status, 409);
});
test("Concurrent approvals cannot double-book an item", async () => {
  const a = await makeRequest();
  const b = await makeRequest(other);
  const results = await Promise.all([
    step(owner, a._id, "approve"),
    step(owner, b._id, "approve"),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const db = await Item.findById(item._id);
  assert.equal(db.loans.filter((l) => l.status === "approved").length, 1);
  assert.equal(db.loans.filter((l) => l.status === "rejected").length, 1);
});
test("Permissions, unauthenticated access, duplicate and own-item requests", async () => {
  assert.equal(
    (await request(app).post("/api/items").send(listing)).status,
    401,
  );
  assert.equal(
    (await other.patch("/api/items/" + item._id).send(listing)).status,
    409,
  );
  assert.equal(
    (await owner.post(`/api/items/${item._id}/requests`).send({ dueDate }))
      .status,
    400,
  );
  const l = await makeRequest();
  assert.equal(
    (await borrower.post(`/api/items/${item._id}/requests`).send({ dueDate }))
      .status,
    409,
  );
  assert.equal((await step(other, l._id, "approve")).status, 403);
  assert.equal((await step(other, l._id, "cancel")).status, 403);
  assert.equal((await other.get("/api/admin/reports")).status, 403);
  assert.deepEqual((await other.get("/api/requests")).body, []);
});
test("Cancellation releases reserved item; active loans cannot be edited or deleted", async () => {
  const l = await makeRequest();
  await step(owner, l._id, "approve");
  assert.equal((await owner.delete("/api/items/" + item._id)).status, 409);
  assert.equal(
    (await owner.patch("/api/items/" + item._id).send(listing)).status,
    409,
  );
  assert.equal((await step(borrower, l._id, "cancel")).status, 200);
  assert.equal((await request(app).get("/api/items")).body[0].available, true);
  assert.equal(
    (
      await owner
        .patch("/api/items/" + item._id)
        .send({ ...listing, title: "Updated" })
    ).status,
    200,
  );
});
test("Donation completes without a return and updates actual donation count", async () => {
  await owner
    .patch("/api/items/" + item._id)
    .send({ ...listing, mode: "donate" });
  const l = await makeRequest();
  await step(owner, l._id, "approve");
  const r = await borrower.get("/api/requests");
  assert.equal(
    (await step(owner, l._id, "handover", { code: r.body[0].pickupCode }))
      .status,
    200,
  );
  assert.equal((await request(app).get("/api/stats")).body.donations, 1);
  assert.equal((await request(app).get("/api/items")).body[0].available, false);
  assert.equal((await step(borrower, l._id, "return")).status, 409);
});
test("Need offers validate item ownership, duplicates and author-only resolution", async () => {
  const n = await borrower.post("/api/needs").send({
    title: "Need calculator",
    description: "For tomorrow",
    category: "Calculators",
  });
  assert.equal(n.status, 201);
  assert.equal(
    (
      await other
        .post(`/api/needs/${n.body._id}/offers`)
        .send({ itemId: item._id })
    ).status,
    400,
  );
  assert.equal(
    (
      await owner
        .post(`/api/needs/${n.body._id}/offers`)
        .send({ itemId: item._id })
    ).status,
    200,
  );
  assert.equal(
    (
      await owner
        .post(`/api/needs/${n.body._id}/offers`)
        .send({ itemId: item._id })
    ).status,
    409,
  );
  assert.equal(
    (await owner.patch(`/api/needs/${n.body._id}`).send({ resolved: true }))
      .status,
    403,
  );
  assert.equal(
    (await borrower.patch(`/api/needs/${n.body._id}`).send({ resolved: true }))
      .status,
    200,
  );
});
test("Moderation removes item but active return remains possible", async () => {
  const l = await makeRequest();
  await step(owner, l._id, "approve");
  const r = await borrower.get("/api/requests");
  await step(owner, l._id, "handover", { code: r.body[0].pickupCode });
  const report = await other
    .post("/api/reports")
    .send({ item: item._id, reason: "Misleading condition" });
  assert.equal(report.status, 201);
  assert.equal(
    (
      await admin
        .patch("/api/admin/reports/" + report.body._id)
        .send({ action: "remove" })
    ).status,
    200,
  );
  assert.equal((await request(app).get("/api/items")).body.length, 0);
  assert.equal((await step(borrower, l._id, "return")).status, 200);
  assert.equal((await step(owner, l._id, "confirm-return")).status, 200);
  assert.equal((await Item.findById(item._id)).available, false);
});
test("Validation, origin protection, role escalation, logout and malformed image", async () => {
  for (const origin of ["http://localhost:5173", "http://127.0.0.1:5173"]) {
    await request(app).post("/api/auth/register").set("Origin", origin).send({}).expect(400);
  }
  const deployed = createApp({ secret: "production-origin-test-only-secret-value", production: true, origin: "https://campus.example" });
  await request(deployed).post("/api/auth/register").set("Origin", "http://127.0.0.1:5173").send({}).expect(403);
  assert.equal(
    (
      await request(app)
        .post("/api/auth/login")
        .set("Origin", "https://evil.example")
        .send({})
    ).status,
    403,
  );
  assert.equal(
    (
      await owner
        .post("/api/items")
        .send({ ...listing, image: "data:image/png;base64,invalid" })
    ).status,
    400,
  );
  assert.equal(
    (
      await borrower
        .post(`/api/items/${item._id}/requests`)
        .send({ dueDate: "2020-01-01T00:00:00.000Z" })
    ).status,
    400,
  );
  await borrower
    .patch("/api/me")
    .send({ name: "Changed", department: "IT", year: 4, role: "admin" });
  assert.equal((await borrower.get("/api/me")).body.role, "student");
  await borrower.post("/api/auth/logout");
  assert.equal((await borrower.get("/api/me")).status, 401);
  assert.equal(
    (await owner.post("/api/items/not-an-id/requests").send({ dueDate }))
      .status,
    400,
  );
});

test("Notifications persist, stay private, and follow request state changes", async () => {
  const loan = await makeRequest();
  const inbox = await owner.get("/api/notifications");
  assert.equal(inbox.status, 200);
  assert.equal(inbox.body.unread, 1);
  assert.equal(inbox.body.notifications[0].title, "New item request");
  const notificationId = inbox.body.notifications[0]._id;
  assert.equal(
    (await other.patch(`/api/notifications/${notificationId}/read`)).status,
    404,
  );
  assert.equal((await other.get("/api/notifications")).body.unread, 0);
  assert.equal((await request(app).get("/api/notifications")).status, 401);
  assert.equal(
    (await owner.patch(`/api/notifications/${notificationId}/read`)).status,
    200,
  );
  assert.equal((await owner.get("/api/notifications")).body.unread, 0);
  assert.equal((await step(owner, loan._id, "approve")).status, 200);
  const borrowerInbox = await borrower.get("/api/notifications");
  assert.equal(borrowerInbox.body.unread, 1);
  assert.equal(
    borrowerInbox.body.notifications[0].title,
    "Your request was approved",
  );
  assert.equal(
    JSON.stringify(borrowerInbox.body).includes("pickupCode"),
    false,
  );
  await borrower.patch("/api/notifications/read-all");
  assert.equal((await borrower.get("/api/notifications")).body.unread, 0);
  assert.equal(
    (await borrower.get("/api/notifications")).body.notifications.length,
    1,
  );
});

test("Due reminders are deduplicated and stop once a return is requested", async () => {
  const loan = await makeRequest();
  const student = await User.findOne({ email: "borrower@campus.test" });
  await Item.updateOne(
    { _id: item._id, "loans._id": loan._id },
    {
      $set: {
        "loans.$.status": "borrowed",
        "loans.$.dueDate": new Date(Date.now() + 86400000),
      },
    },
  );
  await Promise.all([dueReminders(student._id), dueReminders(student._id)]);
  assert.equal(
    await Notification.countDocuments({ recipient: student._id }),
    1,
  );
  await dueReminders(student._id, new Date(Date.now() + 3 * 86400000));
  await dueReminders(student._id, new Date(Date.now() + 3 * 86400000));
  assert.equal(
    await Notification.countDocuments({ recipient: student._id }),
    2,
  );
  await Item.updateOne(
    { _id: item._id, "loans._id": loan._id },
    { $set: { "loans.$.status": "return-requested" } },
  );
  await dueReminders(student._id);
  assert.equal(
    await Notification.countDocuments({ recipient: student._id }),
    2,
  );
});

test("Authenticated live stream sends content-free updates after successful writes", async () => {
  assert.equal((await request(app).get("/api/events")).status, 401);
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: "owner@campus.test", password: "TestPassword123!" });
  const cookie = login.headers["set-cookie"][0].split(";")[0];
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/events`,
      { headers: { cookie }, signal: controller.signal },
    );
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/event-stream/);
    const reader = response.body.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /event: ready/);
    await makeRequest();
    const update = await reader.read();
    assert.match(
      new TextDecoder().decode(update.value),
      /event: change\ndata: \{\}/,
    );
    await reader.cancel();
  } finally {
    clearTimeout(timeout);
    controller.abort();
    app.locals.closeStreams();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Immediate registration and password recovery support single-use tokens and revoke sessions", async () => {
  const agent = request.agent(app);
  const data = {
    name: "New student",
    email: "new@example.test",
    password: "Campus1!",
    department: "IT",
    year: 2,
  };
  assert.equal(
    (
      await agent
        .post("/api/auth/register")
        .send({ ...data, password: "weakpassword" })
    ).status,
    400,
  );
  await agent.post("/api/auth/register").send({ ...data, password: "Campu1!" }).expect(400);
  assert.equal((await agent.post("/api/auth/register").send(data)).status, 201);
  assert.match(
    mail.findLast((m) => m.to === data.email).subject,
    /Successfully registered/,
  );
  assert.equal((await agent.get("/api/me")).status, 200);
  assert.equal((await agent.post("/api/auth/login").send(data)).status, 200);
  const generic = await agent
    .post("/api/auth/forgot-password")
    .send({ email: data.email });
  assert.deepEqual(
    (
      await agent
        .post("/api/auth/forgot-password")
        .send({ email: "unknown@example.test" })
    ).body,
    generic.body,
  );
  const reset = mail
    .findLast((m) => m.to === data.email)
    .text.match(/#reset=([a-f0-9]+)/)[1];
  await User.updateOne({ email: data.email }, { resetExpires: new Date(0) });
  assert.equal(
    (
      await request(app)
        .post("/api/auth/reset-password")
        .send({ token: reset, password: "ReplacementPass123!" })
    ).status,
    400,
  );
  await agent.post("/api/auth/forgot-password").send({ email: data.email });
  const fresh = mail
    .findLast((m) => m.to === data.email)
    .text.match(/#reset=([a-f0-9]+)/)[1];
  await agent.post("/api/auth/reset-password")
    .send({ token: fresh, password: "Reset2!" }).expect(400);
  assert.equal(
    (
      await request(app)
        .post("/api/auth/reset-password")
        .send({ token: fresh, password: "Reset22!" })
    ).status,
    200,
  );
  assert.equal((await agent.get("/api/me")).status, 401);
  assert.equal(
    (
      await request(app)
        .post("/api/auth/reset-password")
        .send({ token: fresh, password: "ReplacementPass123!" })
    ).status,
    400,
  );
  assert.equal((await agent.post("/api/auth/login").send(data)).status, 401);
  assert.equal(
    (
      await agent
        .post("/api/auth/login")
        .send({ ...data, password: "Reset22!" })
    ).status,
    200,
  );
});

test("Engineering sale stays in the seller and buyer dashboards at the agreed price", async () => {
  const offer = { ...listing, category: "Microcontrollers & robotics", mode: "sell", price: 850 };
  const published = await owner.post("/api/items").send(offer);
  assert.equal(published.status, 201);
  const id = published.body._id;
  const owned = await owner.get("/api/items?mine=true");
  assert.ok(owned.body.some(i => i._id === id));
  assert.deepEqual((await borrower.get("/api/items?mine=true")).body, []);
  assert.equal((await borrower.post(`/api/items/${id}/requests`).send({})).status, 201);
  const [incoming] = (await owner.get("/api/requests")).body;
  const [outgoing] = (await borrower.get("/api/requests")).body;
  assert.equal(incoming.isOwner, true);
  assert.equal(outgoing.isOwner, false);
  assert.equal(outgoing.mode, "sell");
  assert.equal(outgoing.price, 850);
  assert.deepEqual((await other.get("/api/requests")).body, []);
  const actions = `/api/items/${id}/requests/${incoming._id}/`;
  assert.equal((await owner.post(actions + "approve")).status, 200);
  const [approved] = (await borrower.get("/api/requests")).body;
  assert.equal((await owner.post(actions + "handover").send({ code: approved.pickupCode })).status, 200);
  const [completed] = (await borrower.get("/api/requests")).body;
  assert.equal(completed.status, "sold");
  assert.equal(completed.price, 850);
});


test("private chat is scoped to one request, retry-safe and read-only after cancellation", async () => {
  const loan = await makeRequest();
  await makeRequest(other);
  const path = "/api/requests/" + loan._id + "/messages";
  const body = { text: "Library at noon?", clientId: crypto.randomUUID() };
  await other.get(path).expect(404);
  await other.post(path).send(body).expect(404);
  await borrower.post(path).send(body).expect(201);
  await borrower.post(path).send(body).expect(201);
  assert.deepEqual((await owner.get(path)).body.messages.map(m => m.text), [body.text]);
  assert.equal(await Notification.countDocuments({ key: /:chat:/ }), 1);
  await step(borrower, loan._id, "cancel").expect(200);
  await owner.post(path).send(body).expect(409);
  await borrower.get(path).expect(200);
});

test("wishlist is private and excludes withdrawn listings", async () => {
  const path = "/api/wishlist/" + item._id;
  await owner.post(path).expect(400);
  await borrower.post(path).expect(200);
  await borrower.post(path).expect(200);
  assert.equal((await borrower.get("/api/wishlist")).body.length, 1);
  assert.deepEqual((await other.get("/api/wishlist")).body, []);
  await borrower.delete(path).expect(200);
  assert.deepEqual((await borrower.get("/api/wishlist")).body, []);
  await borrower.post(path).expect(200);
  await Item.updateOne({ _id: item._id }, { removed: true });
  assert.deepEqual((await borrower.get("/api/wishlist")).body, []);
});

test("public profiles validate photos and hide bios without sharing private fields", async () => {
  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 200, height: 200, channels: 3, background: "red" } }).png().toBuffer();
  const data = { name: "Student", department: "IT", year: 3, bio: "Robotics club" };
  await owner.patch("/api/me").send({ ...data, photo: "invalid" }).expect(400);
  await User.collection.updateOne({ _id: new mongoose.Types.ObjectId(item.owner?._id ?? item.owner) }, { $set: { bio: data.bio } });
  await owner.patch("/api/me").send({ ...data, photo: "data:image/png;base64," + png.toString("base64") }).expect(200);
  const profile = (await other.get("/api/items")).body[0].owner;
  assert.equal(profile.bio, undefined);
  assert.match(profile.photo, /^data:image\/webp/);
  assert.equal(profile.email, undefined);
  assert.equal(profile.wishlist, undefined);
});

test("cloud photos are processed, reused on edit and cleaned up on replacement", async () => {
  const { cloudStorage } = await import("../server/storage.js");
  const sharp = (await import("sharp")).default;
  const uploads = [], removed = [];
  const storage = cloudStorage({ CLOUDINARY_CLOUD_NAME: "mock", CLOUDINARY_API_KEY: "test", CLOUDINARY_API_SECRET: "test" }, {
    async upload(data, { public_id }) {
      uploads.push(data);
      return { public_id, secure_url: "https://res.cloudinary.com/mock/image/upload/v1/" + public_id + ".webp" };
    },
    async destroy(id) { removed.push(id); },
  });
  const site = createApp({ secret: "test-secret-with-at-least-thirty-two-characters", storage, sendMail: null });
  const agent = request.agent(site);
  await agent.post("/api/auth/login").send({ email: "owner@campus.test", password: "TestPassword123!" }).expect(200);
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "red" } }).png().toBuffer();
  const image = "data:image/png;base64," + png.toString("base64");
  const created = (await agent.post("/api/items").send({ ...listing, image }).expect(201)).body;
  assert.match(created.image, /^https:\/\/res.cloudinary.com\//);
  const url = "/api/items/" + created._id;
  await agent.patch(url).send({ ...listing, image: created.image }).expect(200);
  await agent.patch(url).send({ ...listing, image: "https://example.com/file" }).expect(400);
  assert.equal(uploads.length, 1);
  await agent.patch(url).send({ ...listing, image: "" }).expect(200);
  assert.equal(removed.length, 1);
  const data = { name: "Student", department: "IT", year: 3 };
  await agent.patch("/api/me").send({ ...data, photo: image }).expect(200);
  assert.equal((await sharp(Buffer.from(uploads[1].split(",")[1], "base64")).metadata()).width, 192);
  storage.upload = async () => { throw new Error("private upstream error"); };
  await agent.patch("/api/me").send({ ...data, photo: image }).expect(503);
  assert.match((await agent.get("/api/me")).body.photo, /^https:/);
  await agent.patch("/api/me").send({ ...data, photo: "" }).expect(200);
  assert.equal(removed.length, 2);
  await agent.post("/api/auth/forgot-password").send({ email: "owner@campus.test" }).expect(503);
});

test("production rejects unsafe setup, missing origins and excessive recovery requests", async () => {
  const options = { secret: "production-origin-test-only-secret-value", production: true };
  assert.throws(() => createApp(options), /HTTPS/);
  const origin = "https://campus.example";
  const site = createApp({ ...options, origin, sendMail: async () => { throw new Error("offline"); } });
  const path = "/api/auth/forgot-password";
  await request(site).post(path).send({}).expect(403);
  const email = "owner@campus.test";
  for (let i = 0; i < 6; i++)
    await request(site).post(path).set("Origin", origin).send({ email: i ? "unknown@example.test" : email }).expect(i === 5 ? 429 : 200);
  assert.equal((await User.findOne({ email }).select("+resetHash")).resetHash, undefined);
  await request(site).get("/api/me").expect("Cache-Control", "no-store");
});

test("admin review is private, records one decision and closes related reports", async () => {
  await request(app).get("/api/health").expect(200, { ok: true });
  await request(app).get("/api/admin/summary").expect(401);
  await other.get("/api/admin/summary").expect(403);
  const submit = student => student.post("/api/reports").send({ item: item._id, reason: "Wrong listing" }).expect(201);
  const first = (await submit(other)).body;
  await submit(borrower);
  const path = "/api/admin/reports/" + first._id;
  const decision = { action: "remove", note: "Private review note" };
  await other.patch(path).send(decision).expect(403);
  await admin.get("/api/admin/summary").expect(200, { students: 3, open: 2, listings: 1 });
  await admin.patch(path).send(decision).expect(200);
  await admin.patch(path).send({ action: "dismiss" }).expect(409);
  await admin.get("/api/admin/summary").expect(200, { students: 3, open: 0, listings: 0 });
  const history = (await admin.get("/api/admin/reports")).body;
  assert.equal(history.length, 2);
  assert(history.every(r => r.reviewedBy.name === "admin" && r.status === "removed" && r.reviewNote === decision.note && r.reviewedAt));
  for (const student of [owner, borrower, other]) {
    const alerts = await student.get("/api/notifications");
    assert(!alerts.text.includes(decision.note));
    assert(alerts.body.notifications.length > 0);
  }
});

test("two simultaneous dismissals record one review and preserve the listing", async () => {
  const report = await other.post("/api/reports").send({item: item._id, reason: "Check condition"}).expect(201);
  const path = "/api/admin/reports/" + report.body._id;
  const responses = await Promise.all([1,2].map(() => admin.patch(path).send({action:"dismiss"})));
  assert.deepEqual(responses.map(r=>r.status).sort(), [200,409]);
  assert.equal((await request(app).get("/api/items")).body.length, 1);
});
test("Marketplace statistics exclude withdrawn listings and handle an empty catalog", async () => {
  const stats = async () => (await request(app).get("/api/stats").expect(200)).body;
  assert.deepEqual(await stats(), { items: 1, available: 1, reuses: 0, donations: 0 });
  await owner.delete("/api/items/" + item._id).expect(200);
  assert.deepEqual(await stats(), { items: 0, available: 0, reuses: 0, donations: 0 });
});
test("Public cache stays separate from owner data and updates after withdrawal", async () => {
  const browse = () => request(app).get("/api/items").expect(200);
  assert.equal((await browse()).body.length, 1);
  assert.deepEqual((await other.get("/api/items?mine=true")).body, []);
  assert.equal((await browse()).body.length, 1);
  await owner.delete("/api/items/" + item._id).expect(200);
  assert.deepEqual((await browse()).body, []);
});
test("Malformed payloads never echo raw account input", async () => {
  const r = await request(app).post("/api/auth/login").type("json").send('{"password":"private"').expect(400);
  assert.deepEqual(r.body, { error: "Invalid JSON" });
});
