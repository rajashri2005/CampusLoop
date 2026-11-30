import "dotenv/config";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
const demo =
  process.argv.includes("--demo") || process.env.DEMO_MODE === "true";
let mongo;
const env = { ...process.env };
if (demo) {
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  await mkdir(".demo-data", { recursive: true });
  mongo = await MongoMemoryServer.create({
    instance: {
      dbPath: process.cwd() + "/.demo-data",
      args: process.platform === "win32" ? [] : ["--nounixsocket"],
      dbName: "campusloop",
    },
  });
  Object.assign(env, {
    MONGODB_URI: mongo.getUri("campusloop"),
    JWT_SECRET: randomBytes(48).toString("hex"),
    NODE_ENV: "development",
    CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    COLLEGE_EMAIL_DOMAIN: "",
  });
  const seed = spawn(process.execPath, ["server/seed.js"], {
    stdio: "inherit",
    env,
  });
  const code = await new Promise((resolve) => seed.on("exit", resolve));
  if (code !== 0) {
    await mongo.stop({ doCleanup: false });
    process.exit(code || 1);
  }
  console.log("Demo database ready. Records persist in .demo-data.");
}
const child = spawn(
  process.execPath,
  [
    "node_modules/concurrently/dist/bin/concurrently.js",
    "-k",
    "node --watch server/index.js",
    "node node_modules/vite/bin/vite.js --host 127.0.0.1 --config client/vite.config.js",
  ],
  { stdio: "inherit", env },
);
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  child.kill("SIGTERM");
  await mongo?.stop({ doCleanup: false });
  process.exit(typeof code === "number" ? code : 0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", stop);
