import { MongoMemoryServer } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { createServer } from "node:net";

const db = await MongoMemoryServer.create();
let child;
try {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const origin = "https://campus.example";
  child = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, DOTENV_CONFIG_PATH: "no-test-env-file",
      NODE_ENV:"production", MONGODB_URI:db.getUri(), PORT:String(port),
      JWT_SECRET: randomBytes(40).toString("hex"), CLIENT_ORIGIN:"",
      RENDER_EXTERNAL_URL:origin, MAIL_FROM:"test@example.test", BREVO_API_KEY:"test",
      CLOUDINARY_CLOUD_NAME:"", CLOUDINARY_API_KEY:"", CLOUDINARY_API_SECRET:"" },
    stdio:["ignore","pipe","inherit"],
  });
  await once(child.stdout, "data", {signal:AbortSignal.timeout(20000)});
  const base = "http://127.0.0.1:" + port;
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert(page.headers.get("content-security-policy").includes("res.cloudinary.com"));
  const script = (await page.text()).match(/src="(\/assets\/[^"]+\.js)"/)[1];
  assert.equal((await fetch(base+script)).status,200);
  assert.deepEqual(await (await fetch(base+"/api/health")).json(),{ok:true});
  assert.equal((await fetch(base+"/api/admin/summary")).status,401);
  const logout = await fetch(base+"/api/auth/logout",{method:"POST", headers:{Origin:origin}});
  assert.equal(logout.status,200);
  assert.match(logout.headers.get("set-cookie"),/Secure/);
  assert.equal((await fetch(base+"/api/auth/logout",{method:"POST", headers:{Origin:"https://other.example"}})).status,403);
  console.log("Production start, assets, database, admin access, cookie and origin checks passed.");
} finally {
  child?.kill();
  await db.stop();
}
