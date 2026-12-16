import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { cloudStorage } from "./storage.js";
import { sendAccountMail } from "./mail.js";
const production = process.env.NODE_ENV === "production";
const storage = cloudStorage();
if (production && !process.env.MONGODB_URI) throw new Error("Production requires MONGODB_URI.");
const mailReady = Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM) || ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM"].every(key => process.env[key]?.trim());
if (production && !mailReady) throw new Error("Configure account email for password recovery before production startup.");
if (!mailReady) console.warn("Account emails disabled. Configure account email to enable recovery.");
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusloop",
);
const app = createApp({
  secret: process.env.JWT_SECRET,
  origin: process.env.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL,
  proxyHops: production && process.env.TRUST_PROXY_HOPS === "1" ? 1 : 0,
  production,
  storage,
  sendMail: mailReady ? sendAccountMail : null,
});
const server = app.listen(process.env.PORT || 4000, () =>
  console.log("CampusLoop API ready on port " + (process.env.PORT || 4000)),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    app.locals.closeStreams();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
