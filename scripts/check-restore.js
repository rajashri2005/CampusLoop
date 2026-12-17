import { MongoMemoryServer } from "mongodb-memory-server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import * as models from "../server/models.js";
const run = promisify(execFile);
const folder = await mkdtemp(join(tmpdir(), "campusloop-drill-"));
const archive = join(folder, "synthetic.gz");
const mongo = await MongoMemoryServer.create();
try {
  const source = mongo.getUri("drill");
  await mongoose.connect(source);
  await Promise.all(Object.values(models).map((m) => m.init()));
  const [a, b] = await models.User.create([
    { email: "a@example.test", name: "Owner" },
    { email: "b@example.test", name: "Borrower" },
  ]);
  const item = await models.Item.create({
    owner: a._id,
    title: "Textbook",
    loans: [{ borrower: b._id, status: "returned", completedAt: new Date() }],
  });
  await models.Message.create({
    request: item.loans[0]._id,
    sender: b._id,
    text: "Test",
    clientId: "fixture",
  });
  await models.Need.create({
    owner: b._id,
    title: "Book",
    offers: [{ owner: a._id, item: item._id }],
  });
  await models.Report.create({
    reporter: b._id,
    item: item._id,
    status: "dismissed",
  });
  await models.Notification.create({
    recipient: a._id,
    key: "drill",
    title: "Test notification",
  });
  const db = mongoose.connection.getClient().db("restored");
  assert.equal((await db.listCollections().toArray()).length, 0);
  await run("mongodump", ["--uri", source, "--archive=" + archive, "--gzip"]);
  await run("mongorestore", [
    "--uri",
    mongo.getUri(),
    "--archive=" + archive,
    "--gzip",
    "--nsFrom=drill.*",
    "--nsTo=restored.*",
    "--stopOnError",
  ]);
  for (const model of Object.values(models)) {
    const name = model.collection.name;
    const snapshot = async (c) => ({
      docs: await c.find().sort({ _id: 1 }).toArray(),
      indexes: (await c.indexes()).sort((a, b) => a.name.localeCompare(b.name)),
    });
    const original = await snapshot(mongoose.connection.db.collection(name));
    assert.ok(original.docs.length > 0);
    assert.deepEqual(await snapshot(db.collection(name)), original);
    console.log(
      name,
      original.docs.length,
      "documents and",
      original.indexes.length,
      "indexes verified",
    );
  }
} finally {
  await mongoose.disconnect();
  await mongo.stop();
  await rm(archive, { force: true });
  const { rmdir } = await import("node:fs/promises");
  await rmdir(folder);
}
