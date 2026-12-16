import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { cloudStorage } from "./storage.js";
import { sendAccountMail } from "./mail.js";
const production = process.env.NODE_ENV === "production";
const storage = cloudStorage();
const mailReady = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM"].every(key => process.env[key]?.trim());
if (production && !mailReady) throw new Error("Configure SMTP for password recovery before production startup.");
if (!mailReady) console.warn("Account emails disabled. Configure SMTP to enable recovery.");
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusloop",
);
const app = createApp({
  secret: process.env.JWT_SECRET,
  origin: process.env.CLIENT_ORIGIN,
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
