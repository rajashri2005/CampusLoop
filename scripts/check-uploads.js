import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "../server/app.js";
import { cloudStorage } from "../server/storage.js";

const live = process.argv.includes("--cloud");
const storage = live ? cloudStorage() : null;
if (live && !storage) throw new Error("Cloudinary settings are missing.");
const pending = new Set();
const tracked = storage && {
  async upload(data) {
    const url = await storage.upload(data);
    pending.add(url);
    return url;
  },
  async remove(url) {
    assert(pending.has(url));
    await storage.remove(url);
    pending.delete(url);
  },
};
async function verify(url, width, height) {
  let buffer;
  if (live) {
    assert(pending.has(url));
    const response = await fetch(url, { headers: { Accept: "image/webp" }, signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^image\/webp/);
    // A generic request can receive an alternate format from a delivery proxy.
    const generic = await fetch(url, { signal: AbortSignal.timeout(20000) });
    assert.equal(generic.status, 200);
    const original = await sharp(Buffer.from(await generic.arrayBuffer())).metadata();
    assert(["png", "jpeg", "webp"].includes(original.format));
    assert.deepEqual([original.width, original.height], [width, height]);
    buffer = Buffer.from(await response.arrayBuffer());
  } else {
    assert(url.startsWith("data:image/webp;base64,"));
    buffer = Buffer.from(url.split(",")[1], "base64");
  }
  const meta = await sharp(buffer).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ["webp", width, height]);
  assert.equal(meta.exif, undefined);
  await sharp(buffer).raw().toBuffer();
}
async function fixture(format, background) {
  const data = await sharp({ create: { width: 1600, height: 1200, channels: 3, background } })
    .toFormat(format).toBuffer();
  return "data:image/" + format + ";base64," + data.toString("base64");
}
const mongo = await MongoMemoryServer.create();
try {
  await mongoose.connect(mongo.getUri());
  const app = createApp({ secret: randomBytes(32).toString("hex"), storage: tracked, sendMail: null });
  const student = request.agent(app);
  const profile = { name: "Upload Test", department: "IT", year: 3 };
  await student.post("/api/auth/register").send({
    ...profile, email: "upload@example.test", password: randomBytes(20).toString("hex") + "Az1!",
  }).expect(201);
  const png = await fixture("png", "indigo");
  const jpeg = await fixture("jpeg", "orange");
  const webp = await fixture("webp", "teal");
  await student.patch("/api/me").send({ ...profile, photo: png }).expect(200);
  const photo = (await student.get("/api/me").expect(200)).body.photo;
  await verify(photo, 192, 144);
  const listing = { title: "Test calculator", description: "Temporary upload check",
    category: "Calculators", department: "IT", condition: "Good", mode: "lend" };
  const item = (await student.post("/api/items").send({ ...listing, image: jpeg }).expect(201)).body;
  const path = "/api/items/" + item._id;
  const reload = async () => (await request(app).get("/api/items").expect(200)).body[0];
  const first = await reload();
  assert(first.owner.photo === photo && first.image === item.image);
  await verify(first.image, 1000, 750);
  console.log("Profile PNG and listing JPEG resized, reloaded and decoded.");
  await student.patch(path).send({ ...listing, title: "Updated title" }).expect(200);
  assert((await reload()).image === first.image);
  await student.patch(path).send({ ...listing, image: webp }).expect(200);
  const replacement = (await reload()).image;
  assert(replacement !== first.image);
  await verify(replacement, 1000, 750);
  await student.patch(path).send({ ...listing, image: "data:image/png;base64,AAAA" }).expect(400);
  const oversized = "data:image/png;base64," + Buffer.alloc(2097153).toString("base64");
  await student.patch(path).send({ ...listing, image: oversized }).expect(413);
  assert((await reload()).image === replacement);
  console.log("Edit preserved image, WebP replacement passed, corrupt and oversized files rejected.");
  await student.patch(path).send({ ...listing, image: "" }).expect(200);
  await student.patch("/api/me").send({ ...profile, photo: "" }).expect(200);
  const final = await reload();
  assert(!final.image && !final.owner.photo);
  assert.equal(pending.size, 0);
  console.log("Removal passed. Storage tested:", live ? "Cloudinary" : "local MongoDB");
} finally {
  await mongoose.disconnect();
  await mongo.stop();
  for (const url of pending) await storage.remove(url);
}
