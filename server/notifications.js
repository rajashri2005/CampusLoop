import { Item, Notification } from "./models.js";

export async function notify(
  recipient,
  key,
  title,
  message,
  page = "My dashboard",
) {
  try {
    await Notification.updateOne(
      { recipient, key },
      {
        $setOnInsert: { recipient, key, title, message, page },
      },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

// One reminder per loan and phase, even across restarts or multiple open tabs.
export async function dueReminders(recipient, now = new Date()) {
  const soon = new Date(now.getTime() + 2 * 86400000);
  const items = await Item.find({
    loans: {
      $elemMatch: {
        borrower: recipient,
        status: "borrowed",
        dueDate: { $lte: soon },
      },
    },
  });
  for (const item of items) {
    for (const loan of item.loans) {
      if (
        String(loan.borrower) !== String(recipient) ||
        loan.status !== "borrowed" ||
        !loan.dueDate ||
        loan.dueDate > soon
      )
        continue;
      const overdue = loan.dueDate < now;
      await notify(
        recipient,
        `${loan._id}:${overdue ? "overdue" : "due-soon"}`,
        overdue ? "An item is overdue" : "Your return date is coming up",
        `${item.title} is due ${loan.dueDate.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}. Open your dashboard to arrange the return.`,
      );
    }
  }
}
