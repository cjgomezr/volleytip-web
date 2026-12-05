import type { emailEs } from "./email-es";

// Texts of the emails the site sends.
export const emailEn = {
  "email.sample.subject": "VolleyTip test email",
  "email.sample.title": "Test email",
  "email.sample.greeting": "Hi {name},",
  "email.sample.body": "This is a test email from volleytip.com.",
  "email.sample.button": "Visit volleytip.com",
  "email.reply.title": "Our reply",
  "email.footer.help":
    "Questions? Reply to this email or message us on WhatsApp at {phone}.",
  "email.footer.signature": "VolleyTip · Colombia",
} as const satisfies Record<keyof typeof emailEs, string>;
