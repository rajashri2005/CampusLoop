# Use ChatGPT 6 Astra to learn and improve this project

If **GPT-6 Astra** is available in your model selector, select it. Availability and exact menu names depend on your account and app; this project does not require an OpenAI API key. ChatGPT helps write and explain the code, while Node.js and MongoDB run the application.

Open the project folder in a coding environment that can work with your local files, or attach the relevant source files in ChatGPT. Grant only the access needed for the work. A general “take all access” message does not connect accounts or give access to your laptop by itself.

OpenAI's prompting guidance recommends giving the desired behavior, relevant code, constraints and a way to verify the result. Source: https://learn.chatgpt.com/docs/prompting

## 1. First run

Ask:

> Help me run the attached CampusLoop MERN project on my Windows laptop. Read README.md and package.json first. I am a third-year IT student. Guide me through npm ci and npm run demo. Explain each command in simple English. Do not replace MongoDB or Express with another stack.

Run the commands in the folder containing package.json. If they fail, provide the exact terminal error and the command you ran. Do not include passwords or your full MongoDB connection string.

## 2. Understand one feature at a time

Ask:

> Read client/src/main.jsx, server/app.js and server/models.js. Explain how a borrow request travels from the React form to MongoDB and back. Use the actual function names. Then ask me five viva questions, one at a time. Do not change code yet.

Other useful topics: login cookies, protected routes, Mongoose populate, image uploads, the need board, admin permissions, and atomic approval.

## 3. Add one feature with clear acceptance criteria

Ask:

> Add a pickup-location field to CampusLoop. Keep the MERN stack. Update the Item schema, server validation, create/edit form, details view and documentation. Only the owner may edit it. Run the existing tests and production build, and explain the changed files. Do not deploy or add external services.

Review the diff, run the app and try the changed feature yourself.

## 4. Debug with evidence

Ask:

> I ran [exact command] and got [exact error]. Expected behavior: [what should happen]. Actual behavior: [what happened]. Here are the relevant files. Find the cause, make the smallest correct fix, and explain why it works. Re-run the relevant checks.

## 5. Prepare for your practical

Ask:

> Act as my project examiner. Use this CampusLoop codebase to ask practical questions about React, Express, MongoDB, authentication and concurrency. Let me answer before correcting me. Help me explain the project in simple English, and use Marathi when I ask.

## 6. Deploy after you understand the local version

Ask:

> Help deploy CampusLoop using a Node-compatible host and MongoDB. Preserve the real MERN backend. First identify which accounts are connected and which configuration is missing. Keep secrets outside Git. Build and test the exact source before deployment, and tell me which steps need my account access.

Always distinguish “code generated”, “tests passed”, “running locally” and “deployed online”. These are separate milestones.
