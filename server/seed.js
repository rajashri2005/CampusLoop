import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User, Item, Need } from "./models.js";
if (process.env.NODE_ENV === "production")
  throw new Error("Demo seed is disabled in production");
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusloop",
);
if (await User.estimatedDocumentCount()) {
  console.log(
    "Seed skipped: database already contains users. No data was changed.",
  );
  await mongoose.disconnect();
  process.exit(0);
}
const password = await bcrypt.hash("CampusLoop123!", 12);
const [a, b, c] = await User.create([
  {
    name: "Aarav Patil",
    email: "aarav@campus.test",
    password,
    department: "Information Technology",
    year: 3,
  },
  {
    name: "Meera Shah",
    email: "meera@campus.test",
    password,
    department: "Computer Science",
    year: 2,
  },
  {
    name: "Campus Admin",
    email: "admin@campus.test",
    password,
    department: "Administration",
    year: 1,
    role: "admin",
  },
]);
await Item.create([
  {
    owner: a._id,
    title: "Introduction to Algorithms",
    category: "Books",
    department: a.department,
    description:
      "A well-kept algorithms textbook with helpful pencil notes. Collect near the central library.",
    condition: "Good",
    mode: "lend",
  },
  {
    owner: b._id,
    title: "Casio scientific calculator",
    category: "Calculators",
    department: b.department,
    description:
      "Scientific calculator for practicals and exams. Please check your exam rules. Meet outside the library.",
    condition: "Like new",
    mode: "lend",
  },
  {
    owner: a._id,
    title: "Arduino starter kit",
    category: "Electronics",
    department: a.department,
    description:
      "Uno-compatible board, jumper wires, breadboard and LEDs. All parts should be returned together.",
    condition: "Good",
    mode: "lend",
  },
  {
    owner: b._id,
    title: "Engineering drawing set",
    category: "Lab & tools",
    department: b.department,
    description:
      "Drawing instruments, compass and scale. No longer needed after first year.",
    condition: "Good",
    mode: "donate",
  },
  {
    owner: a._id,
    title: "Sketchbook & colour pencils",
    category: "Art & stationery",
    department: a.department,
    description:
      "Unused sketchbook and a lightly used set of colour pencils. Free to a student who will use them.",
    condition: "Like new",
    mode: "donate",
  },
  {
    owner: b._id,
    title: "Laptop stand",
    category: "Other",
    department: b.department,
    description:
      "Foldable laptop stand. Available for short study sessions or project work.",
    condition: "Fair",
    mode: "lend",
  },
]);
await Need.create({
  owner: b._id,
  title: "Need a calculator for my practical",
  description:
    "Looking to borrow a scientific calculator for two days next week. Can collect from the library.",
  category: "Calculators",
});
console.log(
  "Demo data created. Accounts: aarav@campus.test, meera@campus.test, admin@campus.test. Password for demo accounts: CampusLoop123!",
);
await mongoose.disconnect();
