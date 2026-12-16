import { test } from "node:test";
import assert from "node:assert/strict";
import { sendViaBrevo } from "../server/mail.js";

test("HTTPS email sends only the intended account message and handles rejection", async () => {
  const message = { to: "student@example.test", subject: "Account", text: "Welcome" };
  const settings = { MAIL_FROM: "CampusLoop <sender@example.test>", BREVO_API_KEY: "test" };
  await sendViaBrevo(message, settings, async (url, options) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["api-key"], settings.BREVO_API_KEY);
    assert.deepEqual(JSON.parse(options.body), {
      sender: { email: "sender@example.test", name: "CampusLoop" },
      to: [{email: message.to}], subject: message.subject, textContent: message.text,
    });
    return {ok:true};
  });
  await assert.rejects(sendViaBrevo(message, settings, async () => ({ok:false})), /delivery failed/);
});
