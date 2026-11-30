import "dotenv/config";
import mongoose from "mongoose";
import { User } from "../server/models.js";
// Promote an already registered account. Never accepts passwords on the CLI.
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Usage: npm run admin -- you@college.edu");
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusloop",
);
const user = await User.findOneAndUpdate(
  { email },
  { role: "admin" },
  { new: true },
);
console.log(
  user
    ? "Admin role assigned to " + user.email
    : "No registered user found for that email.",
);
await mongoose.disconnect();
if (!user) process.exitCode = 1;
