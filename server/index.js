import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusloop",
);
const app = createApp({
  secret: process.env.JWT_SECRET,
  origin: process.env.CLIENT_ORIGIN,
  production: process.env.NODE_ENV === "production",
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
