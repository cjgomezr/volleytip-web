import type { Messages } from "../translate";

import { aboutEn } from "./about-en";
import { contactEn } from "./contact-en";
import { faqEn } from "./faq-en";
import { tipsEn } from "./tips-en";
import { appEn } from "./app-en";
import { panelEn } from "./panel-en";
import { emailEn } from "./email-en";
import { errorsEn } from "./errors";

export const en = {
  "home.title": "VolleyTip",
  "home.description":
    "Volleyball tips in 60 seconds, plus the VolleyTip shop and camps.",
  "home.eyebrow": "Short videos · educational · free",
  "home.headingStart": "Learn volleyball in",
  "home.headingHighlight": "60",
  "home.headingEnd": "seconds",
  "home.intro":
    "Technique, tactics and training for players and coaches of every level.",
  "home.hero.cta": "Watch the tips",
  "home.hero.opensInNewTab": "(opens in a new tab)",
  "home.fundamentals.title": "Learn by skill",
  "home.fundamentals.all": "See all tips",
  "home.fundamentals.count": {
    one: "{count} video",
    other: "{count} videos",
  },
  "notFound.search.label": "Search for a tip",
  "notFound.search.placeholder": "Find a tip: serve, reception…",
  "notFound.search.submit": "Search",
  "home.stats.label": "VolleyTip in numbers",
  "home.about.eyebrow": "Who we are",
  "home.about.title": "Volleyball is for everyone",
  "home.about.text":
    "We started in 2019 with one idea: bring Colombian volleyball to everyone's screen.",
  "home.about.link": "Meet the team",
  "home.about.photoAlt":
    "Camilo, founder of VolleyTip, sitting in his recording studio",
  "notify.title": "Tell me about the next camp",
  "notify.text":
    "No camps are scheduled yet. Leave your email and we will write when registration opens.",
  "notify.emailLabel": "Email",
  "notify.cityLabel": "City (optional)",
  "notify.submit": "Notify me",
  "notify.submitting": "Sending",
  "notify.privacyPrefix": "By submitting you accept the ",
  "notify.privacyLink": "privacy policy",
  "notify.privacySuffix": ".",
  "notify.confirmation": "Done, we will let you know when there is a new camp.",
  "notify.error.email": "Enter a valid email",
  "notify.error.city": "The city can have up to 80 characters",
  "notify.error.verification":
    "We could not verify the submission. Please try again.",
  "notify.error.rateLimited":
    "Too many attempts. Wait a few minutes and try again.",
  "header.skipLink": "Skip to content",
  "header.homeLink": "VolleyTip, go home",
  "header.menuLabel": "Main menu",
  "header.menuOpen": "Open menu",
  "header.menuClose": "Close menu",
  "header.menuDialogLabel": "Menu",
  "header.menuLanguageLabel": "Menu language",
  "header.menu.tips": "Tips",
  "header.menu.camps": "Camps",
  "header.menu.vballTour": "VBall Tour",
  "header.menu.shop": "Shop",
  "header.menu.app": "App",
  "header.menu.about": "About",
  "footer.taglineStart": "Let's keep",
  "footer.taglineAccent": "playing!",
  "footer.navLabel": "Site links",
  "footer.column.explore": "Explore",
  "footer.column.volleytip": "VolleyTip",
  "footer.column.legal": "Legal",
  "footer.link.contact": "Contact",
  "footer.link.faq": "FAQ",
  "footer.link.myPurchases": "My purchases",
  "footer.link.terms": "Terms",
  "footer.link.privacy": "Privacy",
  "footer.social.label": "Social media",
  "footer.social.tiktok": "TikTok",
  "footer.social.instagram": "Instagram",
  "footer.social.youtube": "YouTube",
  "footer.social.facebook": "Facebook",
  "footer.social.whatsapp": "WhatsApp",
  "footer.languageLabel": "Site language",
  "footer.legalLine": "© {year} VolleyTip. Made in Colombia.",
  "legal.version": "Version {version}",
  "legal.effectiveFrom": "In force since {date}",
  "legal.provisionalNotice":
    "This is a provisional text. The final text will be published soon.",
  "languageSwitcher.label": "Language",
  "languageSuggestion.label": "Language suggestion",
  "languageSuggestion.message": "This page is also available in English.",
  "languageSuggestion.accept": "View in English",
  "languageSuggestion.stay": "Stay on this page",
  "priceApproximation.about": "≈ US${amount}",
  "priceApproximation.lessThanOne": "less than US$1",
  "priceApproximation.spoken": {
    one: "approximately {count} dollar",
    other: "approximately {count} dollars",
  },
  "priceApproximation.spokenLessThanOne": "less than 1 dollar",
  "priceApproximation.chargeNote": "You are charged in Colombian pesos.",
  ...aboutEn,
  ...contactEn,
  ...faqEn,
  ...tipsEn,
  ...appEn,
  ...panelEn,
  ...emailEn,
  ...errorsEn,
} as const satisfies Messages;
