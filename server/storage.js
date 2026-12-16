import { v2 as cloudinary } from "cloudinary";
import { randomUUID } from "node:crypto";

export function cloudStorage(env = process.env, uploader = cloudinary.uploader) {
  const { CLOUDINARY_CLOUD_NAME: cloud_name, CLOUDINARY_API_KEY: api_key,
    CLOUDINARY_API_SECRET: api_secret } = env;
  if (!cloud_name && !api_key && !api_secret) return null;
  if (!/^[a-z0-9_-]+$/i.test(cloud_name || "") || !api_key || !api_secret)
    throw new Error("Complete all three Cloudinary settings or leave them blank.");
  const options = { cloud_name, api_key, api_secret, secure: true, timeout: 20000 };
  const prefix = "https://res.cloudinary.com/" + cloud_name + "/image/upload/";
  // Only compensate for clock drift after Cloudinary rejects a stale signature.
  let offset = 0;
  const timestamp = () => Math.floor((Date.now() + offset) / 1000);
  async function signedRequest(run) {
    try {
      return await run(timestamp());
    } catch (error) {
      if (error.http_code !== 400 || !/^Stale request/i.test(error.message)) throw error;
      const response = await fetch("https://api.cloudinary.com/v1_1/", {
        method: "HEAD", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      });
      const delta = Date.parse(response.headers.get("date")) - Date.now();
      if (!Number.isFinite(delta) || Math.abs(delta) > 86400000) throw error;
      offset = delta;
      return run(timestamp());
    }
  }
  return {
    async upload(data) {
      const public_id = "campusloop/" + randomUUID();
      const result = await signedRequest(time =>
        uploader.upload(data, { ...options, public_id, timestamp: time, overwrite: false })
      );
      if (!result.secure_url?.startsWith(prefix) || result.public_id !== public_id)
        throw new Error("Invalid storage response");
      return result.secure_url;
    },
    async remove(url) {
      if (!url?.startsWith(prefix)) return;
      const match = /^v\d+\/(campusloop\/[a-f0-9-]{36})\.webp$/.exec(url.slice(prefix.length));
      if (!match) return;
      await signedRequest(async time => {
        if (!offset) return uploader.destroy(match[1], { ...options, invalidate: true });
        // The SDK destroy method always uses the local clock.
        const params = { public_id: match[1], timestamp: time, invalidate: "true" };
        const signature = cloudinary.utils.api_sign_request(params, api_secret);
        const response = await fetch("https://api.cloudinary.com/v1_1/" + cloud_name + "/image/destroy", {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
          body: new URLSearchParams({ ...params, signature, api_key }),
        });
        const result = await response.json();
        if (!response.ok || !["ok", "not found"].includes(result.result))
          throw new Error("Cloudinary could not remove this image.");
      });
    },
  };
}
