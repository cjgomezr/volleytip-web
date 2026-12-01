import type { emailEs } from "./email-es";

// Texts of the emails the site sends.
export const emailEn = {
  "email.sample.subject": "VolleyTip test email",
  "email.sample.title": "Test email",
  "email.sample.greeting": "Hi {name},",
  "email.sample.body": "This is a test email from volleytip.com.",
} as const satisfies Record<keyof typeof emailEs, string>;
