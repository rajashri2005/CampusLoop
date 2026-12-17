import { retryRead } from "../client/src/retry-read.js";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { Agent, request } from "node:http";
import { once } from "node:events";
import { createApp } from "../server/app.js";
import { User, Item } from "../server/models.js";
const db = await MongoMemoryServer.create();
const secret = randomBytes(32).toString("hex");
let server,
  app,
  operations = 0;
// One independent keep-alive connection per student in addition to their SSE stream.
const agents = Array.from(
  { length: 600 },
  () => new Agent({ keepAlive: true, maxSockets: 1 }),
);
function read(url, headers, i) {
  return new Promise((resolve, reject) => {
    const req = request(url, { agent: agents[i], headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        if (res.statusCode !== 200)
          return reject(Error(String(res.statusCode)));
        try {
          resolve(JSON.parse(Buffer.concat(chunks)));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.setTimeout(45000, () => req.destroy(Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}
try {
  await mongoose.connect(db.getUri(), {
    monitorCommands: true,
    maxPoolSize: 30,
  });
  mongoose.connection.getClient().on("commandStarted", (e) => {
    if (["find", "aggregate", "getMore"].includes(e.commandName)) operations++;
  });
  const students = await User.insertMany(
    Array.from({ length: 600 }, (_, i) => ({
      name: "Student " + i,
      email: i + "@example.test",
      year: 3,
      department: "IT",
    })),
  );
  await Item.insertMany(
    students.map((s, i) => ({
      title: "Book " + i,
      owner: s._id,
      mode: "lend",
      category: "Books",
      condition: "Good",
      department: "IT",
      description: "Test textbook",
    })),
  );
  app = createApp({
    secret,
    production: true,
    origin: "https://campus.example",
    sendMail: null,
  });
  server = app.listen(0, "127.0.0.1", 1024);
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const headers = students.map((s) => ({
    cookie:
      "session=" +
      jwt.sign({ id: s.id, version: 0 }, secret, { expiresIn: "20m" }),
  }));
  const streams = [];
  for (const count of [100, 500, 600]) {
    const start = Date.now();
    for (let i = streams.length; i < count; i += 25) {
      streams.push(
        ...(await Promise.all(
          headers.slice(i, Math.min(count, i + 25)).map(async (h) => {
            const r = await fetch(base + "events", {
              headers: h,
              signal: AbortSignal.timeout(240000),
            });
            if (!r.ok) throw Error("stream " + r.status);
            const reader = r.body.getReader();
            if (
              !new TextDecoder()
                .decode((await reader.read()).value)
                .includes("ready")
            )
              throw Error("stream not ready");
            return reader;
          }),
        )),
      );
    }
    console.log("Streams", streams.length, "setup ms", Date.now() - start);
    if (!process.argv.includes("--cold")) {
      for (let i = 0; i < count; i += 25)
        await Promise.all(
          headers
            .slice(i, Math.min(count, i + 25))
            .map((h, j) => read(base + "me", h, i + j)),
        );
    }
    operations = 0;
    let retries = 0;
    const times = [],
      errors = {},
      begin = Date.now();
    const paths = [
      "me",
      "items",
      "needs",
      "stats",
      "requests",
      "notifications",
      "items?mine=true",
      "wishlist",
    ];
    await Promise.all(
      headers.slice(0, count).map(async (h, i) => {
        for (let j = 0; j < paths.length; j++) {
          const path = paths[(i + j) % paths.length],
            t = Date.now();
          try {
            const data = await retryRead(
              () => read(base + path, h, i),
              () => retries++,
            );
            if (path === "me" && data._id !== students[i].id)
              throw Error("identity");
            if (
              path.includes("mine") &&
              (data.length !== 1 || data[0].owner._id !== students[i].id)
            )
              throw Error("ownership");
            times.push(Date.now() - t);
          } catch (e) {
            const reason = e.cause?.code || e.code || e.message;
            errors[reason] = (errors[reason] || 0) + 1;
            process.exitCode = 1;
          }
        }
      }),
    );
    times.sort((a, b) => a - b);
    console.log({
      sessions: count,
      success: times.length,
      retries,
      errors,
      elapsedMs: Date.now() - begin,
      p50: times[Math.floor(times.length * 0.5)],
      p95: times[Math.floor(times.length * 0.95)],
      operations,
      rssMB: Math.round(process.memoryUsage().rss / 1048576),
    });
  }
  await Promise.allSettled(streams.map((s) => s.cancel()));
} finally {
  agents.forEach((a) => a.destroy());
  app?.locals.closeStreams();
  server?.close();
  server?.closeAllConnections();
  await mongoose.disconnect();
  await db.stop();
}
