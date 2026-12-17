import mongoose from "mongoose";
const { Schema, model } = mongoose;
const ref = { type: Schema.Types.ObjectId, ref: "User", required: true };
const notificationSchema = new Schema(
  {
    recipient: { ...ref, index: true },
    key: { type: String, required: true },
    title: { type: String, required: true },
    message: String,
    page: {
      type: String,
      enum: ["My dashboard", "Need board", "Admin"],
      default: "My dashboard",
    },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);
notificationSchema.index({ recipient: 1, key: 1 }, { unique: true });
notificationSchema.index({ recipient: 1, createdAt: -1 });
export const Notification = model("Notification", notificationSchema);
export const User = model(
  "User",
  new Schema(
    {
      name: String,
      photo: String,
      wishlist: [{ type: Schema.Types.ObjectId, ref: "Item" }],
      email: { type: String, unique: true },
      password: { type: String, select: false },
      sessionVersion: { type: Number, default: 0 },
      resetHash: { type: String, select: false },
      resetExpires: { type: Date, select: false },
      department: String,
      year: Number,
      role: { type: String, default: "student", enum: ["student", "admin"] },
    },
    { timestamps: true },
  ),
);
const loan = new Schema(
  {
    borrower: ref,
    mode: String,
    price: Number,
    status: {
      type: String,
      enum: [
        "pending",
        "approved",
        "borrowed",
        "return-requested",
        "returned",
        "donated",
        "sold",
        "rejected",
        "cancelled",
      ],
      default: "pending",
    },
    message: String,
    dueDate: Date,
    pickupCode: { type: String, select: false },
    completedAt: Date,
  },
  { timestamps: true },
);
export const Item = model(
  "Item",
  new Schema(
    {
      owner: { ...ref, index: true },
      title: String,
      description: String,
      category: String,
      department: String,
      condition: String,
      mode: { type: String, enum: ["lend", "donate", "sell"] },
      price: Number,
      image: String,
      available: { type: Boolean, default: true },
      removed: { type: Boolean, default: false },
      loans: [loan],
    },
    { timestamps: true },
  ).index({ "loans.borrower": 1 }).index({ removed: 1, createdAt: -1 }),
);
export const Need = model(
  "Need",
  new Schema(
    {
      owner: ref,
      title: String,
      description: String,
      category: String,
      resolved: { type: Boolean, default: false },
      offers: [
        { owner: ref, item: { type: Schema.Types.ObjectId, ref: "Item" } },
      ],
    },
    { timestamps: true },
  ),
);
export const Report = model(
  "Report",
  new Schema(
    {
      reporter: ref,
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
      reviewedAt: Date,
      reviewNote: String,
      item: { type: Schema.Types.ObjectId, ref: "Item" },
      reason: String,
      status: {
        type: String,
        default: "open",
        enum: ["open", "dismissed", "removed"],
      },
    },
    { timestamps: true },
  ),
);

const messageSchema = new Schema({
  request: { type: Schema.Types.ObjectId, required: true },
  sender: ref,
  text: { type: String, required: true },
  clientId: { type: String, required: true },
}, { timestamps: true });
messageSchema.index({ request: 1, sender: 1, clientId: 1 }, { unique: true });
messageSchema.index({ request: 1, _id: -1 });
export const Message = model("Message", messageSchema);
