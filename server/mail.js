import nodemailer from "nodemailer";

export async function sendAccountMail(message) {
  const {
    SMTP_HOST,
    SMTP_PORT = "587",
    SMTP_USER,
    SMTP_PASSWORD,
    MAIL_FROM,
  } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !MAIL_FROM) {
    throw Object.assign(
      new Error(
        "Email delivery is not configured. Ask the administrator to set up SMTP.",
      ),
      { status: 503 },
    );
  }
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: SMTP_PORT === "465",
    requireTLS: SMTP_PORT !== "465",
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 10000,
    socketTimeout: 15000,
  });
  try {
    await transport.sendMail({ from: MAIL_FROM, ...message });
  } catch {
    throw Object.assign(
      new Error(
        "Email could not be sent. Please contact the administrator.",
      ),
      { status: 503 },
    );
  } finally {
    transport.close();
  }
}
