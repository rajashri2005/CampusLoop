import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import sharp from "sharp";
import { z } from "zod";
import { randomInt, randomBytes, createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { User, Item, Need, Report, Notification, Message } from "./models.js";
import { notify as persistNotification, dueReminders } from "./notifications.js";
import { sendAccountMail } from "./mail.js";
import { categories } from "../client/src/categories.js";
export { categories };
const str = (n = 200) => z.string().trim().min(1).max(n);
const profile = z.object({
  name: str(80),
  department: str(80),
  year: z.coerce.number().int().min(1).max(6),
});
const listing = z.object({
  title: str(100),
  description: str(2000),
  category: z.enum(categories),
  department: str(80),
  condition: z.enum(["Like new", "Good", "Fair"]),
  mode: z.enum(["lend", "donate", "sell"]),
  price: z.number().int().positive().max(10000000).nullable().optional(),
  image: z.string().max(3000000).optional().default(""),
}).refine((p) => p.mode !== "sell" || p.price != null, { message: "Enter a positive sale price in rupees" }).transform((p) => ({ ...p, price: p.mode === "sell" ? p.price : null }));
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const same = (a, b) => String(a) === String(b);
const validId = (id) => {
  if (!mongoose.isValidObjectId(id)) fail(400, "Invalid record ID");
};
const publicUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  department: u.department,
  year: u.year,
  role: u.role,
  photo: u.photo || "",
});
const active = ["approved", "borrowed", "return-requested"];
export function createApp({
  secret,
  origin = "http://localhost:5173",
  production = false,
  rateLimits = true,
  sendMail = sendAccountMail,
  storage = null,
  proxyHops = 0,
} = {}) {
  if (!secret || secret.length < 32)
    throw new Error("JWT_SECRET must contain at least 32 characters");
  if (production && (secret.startsWith("replace-with-") || !origin.startsWith("https://") || new URL(origin).origin !== origin))
    throw new Error("Set a private JWT_SECRET and a valid HTTPS CLIENT_ORIGIN for production");
  const app = express();
  if (proxyHops === 1) app.set("trust proxy", 1);
  const allowedOrigins = new Set([origin]);
  const localOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];
  if (!production && localOrigins.includes(origin)) {
    for (const localOrigin of localOrigins) allowedOrigins.add(localOrigin);
  }
  const streams = new Set();
  app.locals.closeStreams = () => {
    for (const stream of streams) stream.end();
  };
  // Share only the three unfiltered public reads. Never cache account responses.
  const reads = new Map();
  function shared(key, load) {
    const previous = reads.get(key);
    if (previous && previous.until > Date.now()) return previous.promise;
    const promise = Promise.resolve().then(load);
    reads.set(key, { promise, until: Date.now() + 5000 });
    promise.catch(() => {
      if (reads.get(key)?.promise === promise) reads.delete(key);
    });
    return promise;
  }
  const signal = (id) => {
    for (const stream of streams) {
      if (stream.locals.student === String(id) &&
          !stream.write("event: change\ndata: {}\n\n")) stream.end();
    }
  };
  async function notify(recipient, ...args) {
    await persistNotification(recipient, ...args);
    reads.clear();
    signal(recipient);
  }
  app.use("/api", (req, res, next) => {
    if (["POST", "PATCH", "DELETE"].includes(req.method)) {
      res.on("finish", () => {
        if (res.statusCode >= 400) return;
        reads.clear();
        if (req.user) signal(req.user._id);
      });
    }
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { imgSrc: ["'self'", "data:", "https://res.cloudinary.com"] } },
    }),
  );
  app.use(cookieParser());
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (production && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !req.get("origin"))
      return res.status(403).json({ error: "Missing origin" });
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.get("origin") &&
      !allowedOrigins.has(req.get("origin"))
    )
      return res.status(403).json({ error: "Untrusted origin" });
    next();
  });
  app.use("/api", (req, res, next) => {
    try {
      if (req.cookies.session)
        req.identity = jwt.verify(req.cookies.session, secret, { algorithms: ["HS256"] });
    } catch { /* Authenticated routes reject expired or invalid sessions. */ }
    next();
  });
  if (rateLimits)
    app.use(
      "/api",
      rateLimit({
        windowMs: 60000,
        limit: 180,
        keyGenerator: req => req.identity ? "user:" + req.identity.id : req.ip,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      }),
    );
  const auth = async (req, res, next) => {
    try {
      const payload = req.identity;
      if (!payload) fail(401, "Please sign in");
      req.user = await User.findById(payload.id).lean();
      if (!req.user || payload.version !== req.user.sessionVersion)
        fail(401, "Please sign in");
      next();
    } catch {
      res.status(401).json({ error: "Please sign in" });
    }
  };
  const admin = (req, res, next) =>
    req.user.role === "admin"
      ? next()
      : res.status(403).json({ error: "Admin access required" });
  const session = (res, u) =>
    res.cookie(
      "session",
      jwt.sign({ id: u._id, version: u.sessionVersion }, secret, {
        expiresIn: "7d",
      }),
      {
        httpOnly: true,
        secure: production,
        sameSite: "strict",
        maxAge: 604800000,
        path: "/",
      },
    );
  if (rateLimits)
    app.use(
      "/api/auth",
      rateLimit({
        windowMs: 900000,
        limit: 30,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      }),
    );
  if (rateLimits)
    app.use("/api/auth/forgot-password", rateLimit({
      windowMs: 900000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false,
      message: { error: "Too many reset requests. Try again in 15 minutes." },
    }));
  app.use(express.json({ limit: "4mb" }));
  const strongPassword = z
    .string()
    .min(8, "Use at least 8 characters")
    .max(72)
    .refine(
      (value) =>
        Buffer.byteLength(value, "utf8") <= 72 &&
        /[a-z]/.test(value) &&
        /[A-Z]/.test(value) &&
        /[0-9]/.test(value) &&
        /[^a-zA-Z0-9]/.test(value),
      "Use uppercase, lowercase, a number and a symbol (maximum 72 bytes)",
    );
  const digest = (token) => createHash("sha256").update(token).digest("hex");
  app.post("/api/auth/forgot-password", async (req, res) => {
    const email = z
      .string()
      .trim()
      .toLowerCase()
      .email()
      .max(200)
      .parse(req.body.email);
    if (!sendMail) fail(503, "Email recovery is unavailable. Please contact your campus administrator.");
    const user = await User.findOne({ email });
    if (user) {
      const token = randomBytes(32).toString("hex");
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            resetHash: digest(token),
            resetExpires: new Date(Date.now() + 1800000),
          },
        },
      );
      try {
        await sendMail({
          to: email,
          subject: "Reset your CampusLoop password",
          text: `Choose a new password within 30 minutes: ${origin}/#reset=${token}`,
        });
      } catch {
        await User.updateOne({ _id: user._id, resetHash: digest(token) },
          { $unset: { resetHash: 1, resetExpires: 1 } });
        console.warn("Password reset email failed. Check SMTP delivery.");
      }
    }
    res.json({
      message:
        "If this address has an account and email delivery is available, a password reset link will arrive shortly.",
    });
  });
  const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
  app.post("/api/auth/reset-password", async (req, res) => {
    const { token, password } = z
      .object({ token: tokenSchema, password: strongPassword })
      .parse(req.body);
    const user = await User.findOneAndUpdate(
      {
        resetHash: digest(token),
        resetExpires: { $gt: new Date() },
      },
      {
        $set: { password: await bcrypt.hash(password, 12) },
        $inc: { sessionVersion: 1 },
        $unset: { resetHash: 1, resetExpires: 1 },
      },
    );
    if (!user)
      fail(
        400,
        "This reset link has expired or was already used. Request a new one.",
      );
    if (sendMail) void sendMail({
      to: user.email, subject: "CampusLoop password changed",
      text: "Your password was changed and previous sessions were signed out. If this was not you, contact your campus administrator immediately.",
    }).catch(() => console.warn("Password change email failed."));
    res.clearCookie("session", {
      path: "/",
      httpOnly: true,
      secure: production,
      sameSite: "strict",
    });
    res.json({
      message:
        "Password updated. Sign in with your new password. All previous sessions have ended.",
    });
  });
  app.get("/api/health", async (req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) return res.status(503).json({ ok: false });
      await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 3000 });
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  app.post("/api/auth/register", async (req, res) => {
    const p = profile
      .extend({
        email: z.string().trim().toLowerCase().email().max(200),
        password: strongPassword,
      })
      .parse(req.body);
    const domain = process.env.COLLEGE_EMAIL_DOMAIN;
    if (domain && !p.email.endsWith("@" + domain.toLowerCase()))
      fail(400, "Use your college email address");
    const u = await User.create({
      ...p,
      password: await bcrypt.hash(p.password, 12),
    });
    session(res, u);
    res.status(201).json(publicUser(u));
    if (sendMail) void sendMail({
      to: u.email,
      subject: "Successfully registered with CampusLoop",
      text: "Welcome to CampusLoop! Your account is ready to use.",
    }).catch(() => console.warn("Welcome email failed."));
  });
  app.post("/api/auth/login", async (req, res) => {
    const p = z
      .object({
        email: z.string().trim().toLowerCase().email(),
        password: z.string().max(128),
      })
      .parse(req.body);
    const u = await User.findOne({ email: p.email }).select("+password");
    if (!u || !(await bcrypt.compare(p.password, u.password)))
      fail(401, "Email or password is incorrect");
    session(res, u);
    res.json(publicUser(u));
  });
  app.post("/api/auth/logout", (req, res) => {
    res.clearCookie("session", {
      path: "/",
      httpOnly: true,
      secure: production,
      sameSite: "strict",
    });
    res.json({ ok: true });
  });
  app.get("/api/me", auth, (req, res) => res.json(publicUser(req.user)));
  app.get("/api/events", auth, (req, res) => {
    const student = String(req.user._id);
    if (streams.size >= 1024 || [...streams].filter(s => s.locals.student === student).length >= 5)
      return res
        .status(503)
        .json({ error: "Live updates are busy. Retrying shortly." });
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write("event: ready\ndata: {}\n\n");
    res.locals.student = student;
    streams.add(res);
    const heartbeat = setInterval(() => res.write(": keepalive\n\n"), 25000);
    const renew = setTimeout(() => res.end(), 5 * 60000);
    res.on("close", () => {
      clearInterval(heartbeat);
      clearTimeout(renew);
      streams.delete(res);
    });
  });
  app.get("/api/notifications", auth, async (req, res) => {
    await dueReminders(req.user._id);
    const [notifications, unread] = await Promise.all([
      Notification.find({ recipient: req.user._id })
        .sort({ createdAt: -1 })
        .limit(100),
      Notification.countDocuments({ recipient: req.user._id, readAt: null }),
    ]);
    res.json({ notifications, unread });
  });
  app.patch("/api/notifications/read-all", auth, async (req, res) => {
    await Notification.updateMany(
      { recipient: req.user._id, readAt: null },
      { readAt: new Date() },
    );
    res.json({ ok: true });
  });
  app.patch("/api/notifications/:id/read", auth, async (req, res) => {
    validId(req.params.id);
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id },
      { readAt: new Date() },
    );
    if (!notification) fail(404, "Notification not found");
    res.json({ ok: true });
  });
  app.patch("/api/me", auth, async (req, res) => {
    const changes = profile.extend({
      photo: z.string().max(3000000).optional(),
    }).parse(req.body);
    const updated = await saveImage(changes, "photo", req.user.photo, async () => {
      const user = await User.findOneAndUpdate(
        { _id: req.user._id, photo: req.user.photo ?? null }, changes, { returnDocument: "after" });
      if (!user) fail(409, "Profile changed. Refresh and try again.");
      return user;
    });
    res.json(publicUser(updated));
  });
  // Public catalog never exposes borrower identities or pickup codes.
  const catalog = (i) => {
    const o = i.toObject();
    o.reuseCount = o.loans.filter((l) => l.status === "returned").length;
    o.history = o.loans
      .filter((l) => ["returned", "donated", "sold"].includes(l.status))
      .map((l) => ({ status: l.status, completedAt: l.completedAt }));
    delete o.loans;
    return o;
  };
  app.get("/api/wishlist", auth, async (req, res) => {
    if (!req.user.wishlist?.length) return res.json([]);
    const items = await Item.find({ _id: { $in: req.user.wishlist }, removed: false })
      .populate("owner", "name department photo");
    const byId = new Map(items.map(item => [item.id, item]));
    res.json(req.user.wishlist.slice().reverse()
      .map(id => byId.get(String(id))).filter(Boolean).map(catalog));
  });
  app.post("/api/wishlist/:id", auth, async (req, res) => {
    validId(req.params.id);
    const item = await Item.findOne({ _id: req.params.id, removed: false }).select("owner");
    if (!item) fail(404, "Listing no longer available");
    if (same(item.owner, req.user._id)) fail(400, "This is your own listing");
    await User.updateOne({ _id: req.user._id }, { $addToSet: { wishlist: item._id } });
    res.json({ ok: true });
  });
  app.delete("/api/wishlist/:id", auth, async (req, res) => {
    validId(req.params.id);
    await User.updateOne({ _id: req.user._id }, { $pull: { wishlist: req.params.id } });
    res.json({ ok: true });
  });

  async function conversation(req, res, next) {
    validId(req.params.id);
    const item = await Item.findOne({ "loans._id": req.params.id })
      .select("owner title loans._id loans.borrower loans.status");
    const loan = item?.loans.id(req.params.id);
    if (!loan || (!same(item.owner, req.user._id) && !same(loan.borrower, req.user._id)))
      fail(404, "Conversation unavailable");
    res.locals.thread = { item, loan };
    next();
  }
  const threadPath = "/api/requests/:id/messages";
  app.get(threadPath, auth, conversation, async (req, res) => {
    const filter = { request: req.params.id };
    if (req.query.before) {
      validId(req.query.before);
      filter._id = { $lt: req.query.before };
    }
    const messages = await Message.find(filter).sort({ _id: -1 }).limit(51)
      .select("text sender createdAt");
    res.json({ messages: messages.slice(0, 50).reverse(), more: messages.length > 50 });
  });
  app.post(threadPath, auth, conversation, async (req, res) => {
    const { loan, item } = res.locals.thread;
    if (!["pending", ...active].includes(loan.status)) fail(409, "This exchange has ended");
    const { text, clientId } = z.object({ text: str(1000), clientId: z.string().uuid() }).parse(req.body);
    const sender = req.user._id;
    const message = await Message.findOneAndUpdate(
      { sender, request: loan._id, clientId },
      { $setOnInsert: { text } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    const recipient = same(sender, item.owner) ? loan.borrower : item.owner;
    await notify(recipient, loan.id + ":chat:" + message.id,
      "Message from " + req.user.name, item.title + " - Open conversation");
    res.status(201).json(message);
  });
  app.get("/api/items", async (req, res) => {
    const filter = { removed: false };
    if (req.query.category) filter.category = String(req.query.category);
    if (req.query.department) filter.department = String(req.query.department);
    if (req.query.mode) filter.mode = String(req.query.mode);
    if (req.query.available === "true") filter.available = true;
    if (req.query.mine === "true") {
      return auth(req, res, async () => {
        try {
          res.json(
            (
              await Item.find({ ...filter, owner: req.user._id }).populate(
                "owner",
                "name department photo",
              )
            ).map(catalog),
          );
        } catch (e) {
          res.status(500).json({ error: "Unable to load your items" });
        }
      });
    }
    const browse = async () => {
      let items = await Item.find(filter)
        .populate("owner", "name department photo")
        .sort({ createdAt: -1 })
        .limit(300);
      if (req.query.q) {
        const q = String(req.query.q).slice(0, 100).toLowerCase();
        items = items.filter((i) =>
          (i.title + " " + i.description).toLowerCase().includes(q),
        );
      }
      return items.map(catalog);
    };
    if (Object.keys(req.query).length) return res.json(await browse());
    const body = await shared("items", async () => JSON.stringify(await browse()));
    res.type("json").send(body);
  });
  app.get("/api/stats", async (req, res) => {
    const countLoans = (status) => ({
      $sum: {
        $size: {
          $filter: {
            input: { $ifNull: ["$loans", []] },
            as: "loan",
            cond: { $eq: ["$$loan.status", status] },
          },
        },
      },
    });
    const [stats] = await shared("stats", () => Item.aggregate([
      { $match: { removed: false } },
      {
        $group: {
          _id: null,
          items: { $sum: 1 },
          available: { $sum: { $cond: ["$available", 1, 0] } },
          reuses: countLoans("returned"),
          donations: countLoans("donated"),
        },
      },
      { $project: { _id: 0 } },
    ]));
    res.json(stats ?? { items: 0, available: 0, reuses: 0, donations: 0 });
  });
  async function saveImage(data, field, previous, save) {
    if (data[field] === undefined || data[field] === previous) return save();
    if (data[field]) {
      data[field] = field === "photo" ? await imageData(data[field], 192, 192) : await imageData(data[field]);
      if (storage) {
        try {
          data[field] = await storage.upload(data[field]);
        } catch {
          fail(503, "Photo upload failed. Please try again.");
        }
      }
    }
    const cleanup = async url => {
      if (storage && url?.startsWith("https://"))
        await storage.remove(url).catch(() => console.warn("Cloud photo cleanup failed."));
    };
    let result;
    try {
      result = await save();
    } catch (error) {
      await cleanup(data[field]);
      throw error;
    }
    await cleanup(previous);
    return result;
  }
  async function imageData(value, width = 1000, height = 800) {
    if (!value) return "";
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(value))
      fail(400, "Upload a PNG, JPEG or WebP image");
    if (Buffer.byteLength(value.split(",")[1], "base64") > 2 * 1024 * 1024)
      fail(413, "Image is too large (maximum 2 MB)");
    try {
      return (
        "data:image/webp;base64," +
        (
          await sharp(Buffer.from(value.split(",")[1], "base64"), {
            limitInputPixels: 20000000,
          })
            .rotate()
            .resize(width, height, { fit: "inside", withoutEnlargement: true })
            .webp({ quality: 78 })
            .toBuffer()
        ).toString("base64")
      );
    } catch {
      fail(400, "Image could not be processed");
    }
  }
  app.post("/api/items", auth, async (req, res) => {
    const p = listing.parse(req.body);
    const created = await saveImage(p, "image", undefined, () => Item.create({ ...p, owner: req.user._id }));
    res.status(201).json(created);
  });
  app.patch("/api/items/:id", auth, async (req, res) => {
    validId(req.params.id);
    const p = listing.parse(req.body);
    const filter = {
      _id: req.params.id, owner: req.user._id, removed: false,
      loans: { $not: { $elemMatch: { status: { $in: ["pending", ...active] } } } },
    };
    const current = await Item.findOne(filter).select("image");
    if (!current) fail(409, "Only your own items without open requests can be edited");
    if (!Object.hasOwn(req.body, "image")) delete p.image;
    const item = await saveImage(p, "image", current.image, async () => {
      const updated = await Item.findOneAndUpdate({ ...filter, image: current.image ?? null }, p, { returnDocument: "after" });
      if (!updated) fail(409, "Listing changed. Refresh and try again.");
      return updated;
    });
    res.json(catalog(item));
  });
  app.delete("/api/items/:id", auth, async (req, res) => {
    validId(req.params.id);
    const item = await Item.findOneAndUpdate(
      {
        _id: req.params.id,
        owner: req.user._id,
        loans: { $not: { $elemMatch: { status: { $in: active } } } },
      },
      {
        $set: {
          removed: true,
          available: false,
          "loans.$[pending].status": "rejected",
        },
      },
      { arrayFilters: [{ "pending.status": "pending" }], returnDocument: "after" },
    );
    if (!item) fail(409, "An active loan must be completed before deletion");
    res.json({ ok: true });
  });
  app.post("/api/items/:id/requests", auth, async (req, res) => {
    validId(req.params.id);
    const p = z
      .object({
        message: z.string().trim().max(500).default(""),
        dueDate: z.string().datetime().optional(),
      })
      .parse(req.body);
    const item = await Item.findById(req.params.id);
    if (!item || item.removed) fail(404, "Item not found");
    if (same(item.owner, req.user._id))
      fail(400, "You cannot request your own item");
    if (
      item.mode === "lend" &&
      (!p.dueDate ||
        new Date(p.dueDate) <= new Date() ||
        new Date(p.dueDate) > new Date(Date.now() + 90 * 86400000))
    )
      fail(400, "Choose a return date within the next 90 days");
    const result = await Item.findOneAndUpdate(
      {
        _id: item._id,
        available: true,
        removed: false,
        mode: item.mode,
        mode: item.mode,
        ...(item.mode === "sell" ? { price: item.price } : {}),
        loans: {
          $not: {
            $elemMatch: {
              borrower: req.user._id,
              status: { $in: ["pending", ...active] },
            },
          },
        },
      },
      {
        $push: {
          loans: {
            borrower: req.user._id,
            mode: item.mode,
            price: item.price,
            message: p.message,
            dueDate: item.mode === "lend" ? p.dueDate : undefined,
          },
        },
      },
      { returnDocument: "after" },
    );
    if (!result)
      fail(409, "Item unavailable or you already have an open request");
    const createdLoan = result.loans[result.loans.length - 1];
    await notify(
      item.owner,
      `${createdLoan._id}:pending`,
      "New item request",
      `${req.user.name} requested ${item.title}. Review it in your dashboard.`,
    );
    res.status(201).json({ ok: true });
  });
  app.get("/api/requests", auth, async (req, res) => {
    const items = await Item.find({
      $or: [{ owner: req.user._id }, { "loans.borrower": req.user._id }],
    })
      .select("+loans.pickupCode")
      .populate("owner", "name")
      .populate("loans.borrower", "name");
    const result = [];
    for (const item of items)
      for (const loan of item.loans) {
        const owner = same(item.owner._id, req.user._id),
          borrower = same(loan.borrower._id, req.user._id);
        if (owner || borrower) {
          const l = loan.toObject();
          if (!borrower || loan.status !== "approved") delete l.pickupCode;
          result.push({
            ...l,
            itemId: item._id,
            title: item.title,
            mode: loan.mode || (loan.dueDate ? "lend" : "donate"),
            price: loan.price,
            owner: item.owner,
            isOwner: owner,
          });
        }
      }
    res.json(result.reverse());
  });
  app.post(
    "/api/items/:id/requests/:loanId/:action",
    auth,
    async (req, res) => {
      const { id, loanId, action } = req.params;
      validId(id);
      validId(loanId);
      const item = await Item.findById(id).select("+loans.pickupCode");
      if (!item) fail(404, "Item not found");
      const loan = item.loans.id(loanId);
      if (!loan) fail(404, "Request not found");
      const owner = same(item.owner, req.user._id),
        borrower = same(loan.borrower, req.user._id);
      let from,
        to,
        extra = {};
      if (action === "approve") {
        if (!owner) fail(403, "Only the owner can approve");
        from = "pending";
        to = "approved";
        extra = {
          available: false,
          "loans.$.pickupCode": String(randomInt(100000, 1000000)),
        };
        if (item.removed) fail(409, "Listing removed");
      } else if (action === "reject") {
        if (!owner) fail(403, "Only the owner can reject");
        from = "pending";
        to = "rejected";
      } else if (action === "cancel") {
        if (!borrower && !owner) fail(403, "Not your request");
        if (!["pending", "approved"].includes(loan.status))
          fail(409, "Cannot cancel after handover");
        from = loan.status;
        to = "cancelled";
        if (from === "approved") extra.available = true;
      } else if (action === "handover") {
        if (!owner) fail(403, "Only the owner can confirm handover");
        if (String(req.body.code) !== loan.pickupCode)
          fail(400, "Incorrect pickup code");
        from = "approved";
        to = { donate: "donated", sell: "sold", lend: "borrowed" }[item.mode];
        if (to !== "borrowed") extra["loans.$.completedAt"] = new Date();
      } else if (action === "return") {
        if (!borrower) fail(403, "Only the borrower can request a return");
        from = "borrowed";
        to = "return-requested";
      } else if (action === "confirm-return") {
        if (!owner) fail(403, "Only the owner can confirm return");
        from = "return-requested";
        to = "returned";
        extra = { available: !item.removed, "loans.$.completedAt": new Date() };
      } else fail(400, "Unknown action");
      const filter = {
        _id: id,
        loans: { $elemMatch: { _id: loanId, status: from } },
      };
      if (action === "approve") {
        filter.available = true;
        filter.removed = false;
      }
      const updated = await Item.findOneAndUpdate(
        filter,
        { $set: { "loans.$.status": to, ...extra } },
        { returnDocument: "after" },
      );
      if (!updated)
        fail(
          409,
          "Request changed or item is no longer available. Refresh and try again.",
        );
      if (action === "approve")
        await Item.updateOne(
          { _id: id },
          { $set: { "loans.$[other].status": "rejected" } },
          {
            arrayFilters: [
              { "other._id": { $ne: loan._id }, "other.status": "pending" },
            ],
          },
        );
      const labels = {
        approved: "Your request was approved",
        rejected: "Your request was declined",
        cancelled: "A request was cancelled",
        borrowed: "Pickup confirmed",
        donated: "Donation handover complete",
        sold: "Sale handover complete",
        "return-requested": "A return needs your confirmation",
        returned: "Return confirmed. Thank you!",
      };
      await notify(
        owner ? loan.borrower : item.owner,
        `${loanId}:${to}`,
        labels[to],
        `${item.title}: ${to.replaceAll("-", " ")}. Open your dashboard for details.`,
      );
      if (action === "approve") {
        for (const other of item.loans.filter(
          (l) => String(l._id) !== String(loan._id) && l.status === "pending",
        ))
          await notify(
            other.borrower,
            `${other._id}:rejected`,
            "This item was reserved",
            `${item.title} was reserved for another student. You can explore other available items.`,
          );
      }
      res.json({ ok: true });
    },
  );
  app.get("/api/needs", async (req, res) =>
    res.json(
      await shared("needs", () => Need.find()
        .populate("owner", "name department photo")
        .populate("offers.owner", "name")
        .populate("offers.item", "title available removed")
        .sort({ createdAt: -1 })
        .limit(200)),
    ),
  );
  app.post("/api/needs", auth, async (req, res) =>
    res.status(201).json(
      await Need.create({
        ...z
          .object({
            title: str(100),
            description: str(1000),
            category: z.enum(categories),
          })
          .parse(req.body),
        owner: req.user._id,
      }),
    ),
  );
  app.post("/api/needs/:id/offers", auth, async (req, res) => {
    validId(req.params.id);
    const { itemId } = z.object({ itemId: z.string() }).parse(req.body);
    validId(itemId);
    const item = await Item.findOne({
      _id: itemId,
      owner: req.user._id,
      available: true,
      removed: false,
    });
    if (!item) fail(400, "Offer an available item that you own");
    const n = await Need.findOneAndUpdate(
      {
        _id: req.params.id,
        owner: { $ne: req.user._id },
        resolved: false,
        "offers.item": { $ne: item._id },
      },
      { $push: { offers: { owner: req.user._id, item: item._id } } },
      { returnDocument: "after" },
    );
    if (!n) fail(409, "Need closed, duplicate offer, or your own post");
    await notify(
      n.owner,
      `${n._id}:offer:${item._id}`,
      "Someone can help with your need",
      `${req.user.name} offered ${item.title} for ${n.title}.`,
      "Need board",
    );
    res.json({ ok: true });
  });
  app.patch("/api/needs/:id", auth, async (req, res) => {
    validId(req.params.id);
    const { resolved } = z.object({ resolved: z.boolean() }).parse(req.body);
    const n = await Need.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { resolved },
      { returnDocument: "after" },
    );
    if (!n) fail(403, "Only the author can update this need");
    res.json(n);
  });
  app.post("/api/reports", auth, async (req, res) => {
    const p = z.object({ item: z.string(), reason: str(1000) }).parse(req.body);
    validId(p.item);
    if (!(await Item.exists({ _id: p.item, removed: false })))
      fail(404, "Listing not found");
    if (
      await Report.exists({
        item: p.item,
        reporter: req.user._id,
        status: "open",
      })
    )
      fail(409, "You already reported this listing");
    res.status(201).json(await Report.create({ ...p, reporter: req.user._id }));
  });
  app.get("/api/admin/summary", auth, admin, async (req, res) => {
    const [students, listings, open] = await Promise.all([
      User.countDocuments({ role: "student" }),
      Item.countDocuments({ removed: false }),
      Report.countDocuments({ status: "open" }),
    ]);
    res.json({ students, listings, open });
  });
  app.get("/api/admin/reports", auth, admin, async (req, res) =>
    res.json(await Report.find()
      .populate("item", "title removed")
      .populate("reporter reviewedBy", "name")
      .sort({ createdAt: -1 })),
  );
  app.patch("/api/admin/reports/:id", auth, admin, async (req, res) => {
    validId(req.params.id);
    const { action, note } = z.object({
      action: z.enum(["dismiss", "remove"]),
      note: z.string().trim().max(400).optional(),
    }).parse(req.body);
    const decision = {
      status: action === "remove" ? "removed" : "dismissed",
      reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: note || "",
    };
    const report = await Report.findOneAndUpdate(
      { _id: req.params.id, status: "open" }, { $set: decision }, { returnDocument: "after" },
    );
    if (!report) {
      if (!await Report.exists({ _id: req.params.id })) fail(404, "Report not found");
      fail(409, "This report was already reviewed. Refresh the queue.");
    }
    if (action === "remove") {
      let removed;
      try {
        removed = await Item.findOneAndUpdate(
          { _id: report.item, removed: false },
          { $set: { removed: true, available: false, "loans.$[pending].status": "rejected" } },
          { arrayFilters: [{ "pending.status": "pending" }] },
        ).select("owner title loans.borrower loans.status");
      } catch (error) {
        await Report.updateOne({ _id: report._id }, {
          $set: { status: "open" }, $unset: { reviewedBy: 1, reviewedAt: 1, reviewNote: 1 },
        });
        throw error;
      }
      const related = await Report.find({ item: report.item, status: "open" });
      await Report.updateMany({ item: report.item, status: "open" }, { $set: decision });
      if (removed) {
        await notify(removed.owner, report.id + ":removed", "Listing removed",
          removed.title + " was removed after review. Existing loans can still be returned.");
        for (const loan of removed.loans.filter(l => l.status === "pending"))
          await notify(loan.borrower, loan.id + ":withdrawn", "Request closed", removed.title + " is no longer listed.");
      }
      for (const relatedReport of related)
        await notify(relatedReport.reporter, relatedReport.id + ":review", "Report reviewed", "The reported listing is no longer visible.", "My dashboard");
    }
    await notify(report.reporter, report.id + ":review", "Report reviewed",
      action === "remove" ? "The reported listing is no longer visible." : "The review is complete. No action was taken on your report.", "My dashboard");
    res.json({ ok: true });
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "API route not found" }),
  );
  const dist = fileURLToPath(new URL("../dist", import.meta.url));
  // Vite emits content-hashed files here. Keep HTML revalidatable.
  app.use("/assets", express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(dist));
  app.get("/{*path}", (req, res) =>
    res.sendFile(path.join(dist, "index.html")),
  );
  app.use((err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error: err.issues
          .map((e) => `${e.path.join(".")}: ${e.message}`)
          .join("; "),
      });
    if (err.code === 11000)
      return res
        .status(409)
        .json({ error: "That email is already registered" });
    if (err.type === "entity.too.large")
      return res
        .status(413)
        .json({ error: "Image is too large (maximum 2 MB)" });
    if (!err.status) console.error("Request failed", err.name, err.code);
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
    res.status(err.status || 500).json({
      error: err.status
        ? err.message
        : "Something went wrong. Please try again.",
    });
  });
  return app;
}
