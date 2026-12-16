# Welcome emails and password recovery

Registration signs the student in immediately. SMTP enables welcome emails and single-use password reset links valid for 30 minutes.

## Connect an email service

1. Create an account with an SMTP email provider. Verify the sender address or domain using that provider's instructions.
2. In VS Code, open the `campusloop` folder. Copy `.env.example` to `.env` if you do not already have `.env`. Do not overwrite existing database or signing-secret settings.
3. Add the SMTP host, port, username, password and verified sender from your provider:

```dotenv
SMTP_HOST=your-provider-smtp-host
SMTP_PORT=587
SMTP_USER=your-provider-username
SMTP_PASSWORD=your-provider-password
MAIL_FROM=CampusLoop <your-verified-sender@example.com>
CLIENT_ORIGIN=http://localhost:5173
```

Port 587 requires STARTTLS; port 465 uses TLS immediately. Keep `.env` private; do not paste credentials into chat or commit them. In hosting, set these values as private environment variables and set CLIENT_ORIGIN to the actual HTTPS website address.

4. Restart the app. For local demonstration: `npm run demo`. For a configured database: `npm run dev`.
5. Register and check that the dashboard is accessible immediately. With SMTP configured, check the welcome email.
6. Test Forgot password: request a link, open the email, enter and confirm a strong new password, then sign in. Check spam if needed.

Local development allows immediate sign-in without SMTP and explains when recovery is unavailable. Production startup checks for SMTP settings and an HTTPS origin. Use the exact website origin without a trailing slash. These checks cannot verify inbox delivery.

After a successful reset, check for a password-change alert. No email verification step is required for registration. Recovery is limited to five requests per IP address every 15 minutes. Check the reverse proxy configuration and shared campus network behavior before public rollout.

Previously registered students can sign in with their original email and password.



## Validation

Automated tests use an injected mail sender and synthetic accounts. Actual inbox delivery must be tested after you connect your provider. Public launch also requires HTTPS, a production database, backups and operational monitoring.
