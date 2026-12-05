# Design System: VolleyTip

This file is the visual source of truth. With a mockup, the ui-reviewer
compares against the mockup; **without a mockup, it reviews against this
file**. Keep every rule concrete and verifiable. No "should look nice".

**Mockups live in `docs/mockups/`**, one PNG per screen and state, named
`<Pantalla>--<estado>.png` (see `docs/mockups/README.md` for the full table
and which epic owns each screen). That is where `write-ticket` points its
`Mockup:` field and where the ui-reviewer looks for its Mode A reference.

Every value below was read from the mockup sources in
`docs/mockups/source/*.dc.html`. They are exact, not estimated. The tokens
live in code in `src/app.css` (`@theme`); a new value is added here first and
there second. `src/design-tokens.test.ts` fails if the brand colors drift.

Two rules settle conflicts:

- Mockups rule on how things look. The SRD rules on how things behave. If they
  contradict, the SRD wins. Known differences are listed in
  `docs/mockups/README.md` ("Diferencias conocidas con el SRD").
- A screen with no mobile mockup is built from its desktop mockup plus this
  file (SRD, NFR-007).

## Tokens

### Color

The site is dark by default, with light zones (store, cart, checkout, admin).
There is no separate light theme and no user theme switch.

| Role                | Token            | Value     | Usage                                                              |
| ------------------- | ---------------- | --------- | ------------------------------------------------------------------ |
| Brand red           | `brand-red`      | `#FC0035` | Primary actions, accents in headings, error state                  |
| Brand indigo        | `brand-indigo`   | `#221761` | Cards and panels on dark zones, borders on dark                    |
| Brand night         | `brand-night`    | `#140A35` | Page background on dark zones; text on light zones and on red/lime |
| Brand lime          | `brand-lime`     | `#CDF980` | Announcement bar, highlights, success state, focus ring, hover     |
| Brand mist          | `brand-mist`     | `#D9E6E8` | Text on dark zones; page background on light zones                 |
| Muted text on dark  | `ink-muted`      | `#B3B0D4` | Secondary text and metadata on dark zones                          |
| Muted text on light | `ink-subtle`     | `#5B5680` | Secondary text and metadata on light zones                         |
| Surface on light    | `surface-light`  | `#FFFFFF` | Cards and inputs on light zones                                    |
| Divider on light    | `line-light`     | `#EEF4F5` | Dividers and table rows on light zones                             |
| Deep red            | `brand-red-deep` | `#B0002A` | Error text on light zones (red text on mist fails contrast)        |

Rules:

- Text on `brand-red` and on `brand-lime` is always `brand-night`, never
  white. White on `#FC0035` is 3.9:1 and fails AA.
- `brand-red` is the one accent for actions. `brand-lime` marks state and
  emphasis; it is not a second button color.
- Red as error and lime as success always come with an icon or text, never
  color alone.
- Never place text on a background with contrast below 4.5:1 (3:1 for text of
  24px or more).
- A new color is not invented in a ticket: it is added to this table first.

#### Google sign-in button

The only element that does not use brand colors: Google's branding guidelines
fix them. White pill, 1px inside stroke, full-color "G" at 20px
(`public/brand/google-g.svg`), 10px between logo and text, text in Google Sans
Medium 14/20 (`font-google`, self-hosted, used nowhere else).

| Token            | Value     | Use                |
| ---------------- | --------- | ------------------ |
| `google-surface` | `#FFFFFF` | Button fill        |
| `google-stroke`  | `#747775` | Button border      |
| `google-ink`     | `#1F1F1F` | Button text        |
| `google-hover`   | `#EDEDED` | Fill on hover      |
| `google-pressed` | `#E3E3E3` | Fill while pressed |

### Spacing

Scale read from the mockups: **4 / 8 / 10 / 12 / 14 / 16 / 20 / 24 / 28 / 32 /
48 / 64 px**. Every margin, padding and gap comes from this scale. Same
relationship means same spacing: all cards in a grid share one gap, and the
label-to-input distance is always 6px (the one exception to the scale, fixed
by the `.lb` rule of the mockups).

Layout: content is centered with a maximum width of 1280px and 24px of side
padding (16px under 390px).

### Typography

Two families, self-hosted (no request to Google Fonts):

- **Anton** for display text: page titles and section headings. Always
  uppercase, weight 400, line height 0.95.
- **Archivo** for everything else. Weights 400, 500, 600 and 700.

| Use                      | Family  | Size                      | Weight | Notes                                  |
| ------------------------ | ------- | ------------------------- | ------ | -------------------------------------- |
| Hero title               | Anton   | 72px desktop, 56px mobile | 400    | Uppercase, line height 0.95            |
| Page and section title   | Anton   | 44 / 48 / 56px            | 400    | Uppercase                              |
| Card and block title     | Anton   | 26 / 28 / 30 / 36 / 40px  | 400    | Uppercase                              |
| Lead text                | Archivo | 18 / 20px                 | 400    | Line height 1.5                        |
| Body                     | Archivo | 15 / 16px                 | 400    | Line height 1.5, max about 70ch        |
| Secondary text           | Archivo | 13 / 14px                 | 400    |                                        |
| Eyebrow and small labels | Archivo | 11 / 12px                 | 700    | Uppercase, letter spacing 0.08–0.12em  |
| Button                   | Archivo | 16 / 17px                 | 700    |                                        |
| Form label               | Archivo | 14px                      | 700    |                                        |
| Input text               | Archivo | 16px                      | 400    | Never under 16px (iOS zooms otherwise) |

Hierarchy comes from family, size and weight, never from color alone.
Mobile menu options are 30px (SRD, FR-002).

### Shape & elevation

Radius depends on the kind of element, and each kind has exactly one:

| Element                                 | Token            | Radius |
| --------------------------------------- | ---------------- | ------ |
| Buttons, chips, badges, language switch | `radius-pill`    | 999px  |
| Tags over or next to a video thumbnail  | `radius-tag`     | 6px    |
| Inputs, selects, small tiles            | `radius-control` | 12px   |
| Cards, keypad keys                      | `radius-card`    | 16px   |
| Large panels, modals, bottom sheets     | `radius-panel`   | 24px   |

No drop shadows on dark zones: depth comes from `brand-indigo` surfaces on
`brand-night`. On light zones a card is a white surface on `brand-mist`.
A 2px border in `brand-night` marks inputs on light zones.

### Core components (as drawn in the mockups)

| Component        | Spec                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| Primary button   | Height 54px, pill, background `brand-red`, text `brand-night` 700 17px                             |
| Secondary button | Height 50px, pill, 2px border `brand-mist`, transparent, text `brand-mist` 700 16px (on dark)      |
| Input            | Height 52px, radius 12px, 2px border `brand-night`, white background, 16px text, 16px side padding |
| Form label       | Block, 700 14px, 6px above the input                                                               |
| Eyebrow          | 700 12px, uppercase, letter spacing 0.12em                                                         |
| Announcement bar | Background `brand-lime`, text `brand-night` 700 13px uppercase, letter spacing 0.08em              |
| Icon button      | 44×44px circle, 2px border                                                                         |

Base components are built once in W1 on top of these specs. A ticket that
needs a component missing here adds it to this table in the same PR.

The mockups draw each button only in its default state, and the secondary
button only on dark. The rest was decided in ticket #32, using existing
tokens only, and is the rule from now on. The code lives in
`src/components/` and every state is on display at `/dev/componentes`.

**Variants by zone**

| Component        | On dark zones                         | On light zones                        |
| ---------------- | ------------------------------------- | ------------------------------------- |
| Primary button   | As in the table above                 | Same colors                           |
| Secondary button | 2px border and text `brand-mist`      | 2px border and text `brand-night`     |
| Icon button      | 2px border and icon `brand-mist`      | 2px border and icon `brand-night`     |
| Eyebrow          | Takes the text color of its zone      | Takes the text color of its zone      |
| Announcement bar | Same on both: `brand-lime` background | Same on both: `brand-lime` background |

**Button states**

| State      | On dark zones                                                                        | On light zones                                    |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Hover      | Primary: background `brand-lime`. Outline buttons: border and text `brand-lime`      | All: background `brand-night`, text `brand-mist`  |
| Active     | All: background `brand-mist`, text `brand-night`                                     | All: background `brand-indigo`, text `brand-mist` |
| Focus      | 3px `brand-lime` ring, 3px offset                                                    | 3px `brand-night` ring, 3px offset                |
| Disabled   | Same button at 50% opacity, `not-allowed` cursor                                     | Same                                              |
| Submitting | Text buttons only: full color, a spinning indicator before the label, does not react | Same                                              |

"Outline buttons" are the secondary button and the icon button; they share
their zone and state styles (`src/components/pressable-styles.ts`). Hover
follows the links of the mockups, which turn `brand-lime` on dark and
`brand-night` on light.

Rules:

- Hover only applies to pointers that can hover (`@media (hover: hover)`).
  Touch screens go straight from default to active.
- A pressed button never shrinks: an icon button would drop under the 44px
  touch target.
- Only text buttons have a submitting state; the icon button does not.
  While submitting, a text button keeps focus (`aria-disabled`, not `disabled`)
  and announces the state to screen readers. Its label does not change.
- A long label wraps to a second line. It is never cut with an ellipsis,
  which would hide translated text.

**Text field states** (ticket #33; `src/components/text-field.tsx`)

The field itself is the same on both zones: white background, `brand-night`
text. Its label takes the text color of the zone. On dark zones the
`brand-night` border blends into the page and the field reads as a white
block; that is intended.

| State    | On dark zones                                       | On light zones                                       |
| -------- | --------------------------------------------------- | ---------------------------------------------------- |
| Hover    | Border `brand-lime`                                 | Border thickens inward: 2px more of `brand-night`    |
| Focus    | 3px `brand-lime` ring, 3px offset                   | 3px `brand-night` ring, 3px offset                   |
| Disabled | Same field at 50% opacity, `not-allowed` cursor     | Same                                                 |
| Error    | Border `brand-red`; message in `brand-red` 600 14px | Border `brand-red-deep`; message in `brand-red-deep` |

Rules:

- A field always has a label. The component cannot be used without one.
- The error message goes under the field, 8px below, with an icon before the
  text. A field with an error keeps its error border on hover.
- Help text goes under the field, 8px below, at 13px in the muted text color
  of the zone (`ink-muted` on dark, `ink-subtle` on light). With help and
  error at once, help comes first.
- A required field shows an asterisk after its label, in the label color.
- Placeholder text is `ink-subtle`.
- A long label or a long error message wraps; it is never cut.

**Admin sign-in** (ticket #120; `src/components/panel/sign-in-*.tsx`; sample at
`/dev/entrar`). Drawn in `AdminLogin.png`. From 768px two columns: `brand-night`
with the logo and the panel title (Anton 48px under 768px, 64px from 768px,
96px from 1024px), and `line-light` with the form, 400px wide. Under 768px the
dark column becomes a band over the form. The column heading is Anton 44px, 48px
from 768px.

**Admin shell** (ticket #122; `src/components/panel/`; sample at
`/dev/panel`). The admin content sits on `line-light`, as drawn in the admin
mockups, with white cards.

| Part          | Spec                                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Side menu     | From 768px. 248px wide, `brand-night`. Entries 44px high, 700 14px, radius 12px. Current: `brand-indigo` background and 3px `brand-red` left border              |
| Bottom bar    | Under 768px. `brand-night`, sticks to the bottom, places 56px high, glyph over a 12px label in `ink-muted`. Current: `brand-mist` and 3px `brand-red` top border |
| Pending badge | Pill, `brand-red` background, `brand-night` 700 11px                                                                                                             |
| "Más" list    | White card, rows 56px high, 700 16px, `line-light` dividers                                                                                                      |
| Maintenance   | Full-width stripe over the content, `brand-red` background, `brand-night` 700 14px, with an icon                                                                 |
| Person        | 36px `brand-red` circle with initials, name 700 14px, role 12px `ink-muted`                                                                                      |

**Admin settings** (ticket #129; `src/components/panel/settings/`; sample at
`/dev/ajustes`). No mockup: it follows the shell. Content up to 640px wide, one
white card per setting (radius 16px), title 700 18px and the current state as a
pill: `brand-red` for maintenance on and for an invalid value, `brand-lime` for
the app available, `line-light` otherwise, always with `brand-night` text. The
pill's text names the state; colour only supports it. Turning maintenance on
goes through its own confirmation screen, never a dialog, so it works without
JavaScript.

**Admin messages** (ticket #125; `src/components/panel/messages/`; sample at
`/dev/mensajes`). Content up to 1100px. The filters sit in a white card: search,
reason and status, stacked under 1024px and in one row from there, with a
secondary button. From 1024px the list is a table in a white card (name with up
to two lines of the message, reason, date, status); under 1024px each message is
a stacked row; on phones the status stays at the right and
the date goes on its own line below. At every width the whole row is tappable. Reason badge: pill, `brand-night`
background. Status badge: `brand-red` new, `brand-lime` answered, `brand-mist`
archived, always with `brand-night` text on the light ones and the text naming
the state. The detail has two columns from 1024px (2:1): on the left the message, the
team's replies oldest first and the reply form; on the right status, WhatsApp and
the data. "Send reply" is the primary button; WhatsApp and the status changes are
secondary. Delivery badge: `brand-lime` delivered, `brand-red` bounced or not
sent, `brand-mist` otherwise. An archived message shows "Reopen" in place of the
form.

**Admin FAQs** (ticket #127; `src/components/panel/faqs/`; sample at
`/dev/preguntas`). Content up to 900px. "New question" is the only primary
button of the list; the empty list offers "Create the first question" instead.
Each question is a white card with its position (Anton), its status badge, the
question, one chip per active language, a warning when a published question is
missing a translation, and its secondary buttons (edit, move up, move down,
publish or retire), which wrap on narrow screens. There is no delete button.
Status badge: `brand-mist` draft, `brand-lime` published, `brand-night` with
`brand-mist` text retired, always naming the state. Language chip: pill with a
2px border, solid `brand-night` when translated and dashed `ink-subtle` when
not; the text says which.

**Admin reply templates** (ticket #168;
`src/components/panel/reply-templates/`; sample at `/dev/plantillas`).
Content up to 900px. "New template" is the only primary button of the list; the
empty list offers "Create the first template" instead. One section per
language, titled with its own name (Anton 28px), even when it is empty. Each
template is a white card with its position within the language (Anton), its
status badge (`brand-lime` active, `brand-night` with `brand-mist` text
inactive, always naming the state), its name and its secondary buttons (edit,
move up, move down, deactivate or activate), which wrap on narrow screens.
There is no delete button. The editor is one white card: name, language (a
select when new, plain text afterwards), subject and a 10-row body, each with
its limit as help text; the body help explains `{nombre}`.

**Admin tips** (ticket #153; `src/components/panel/tips/`; sample at
`/dev/tips-panel`). Content up to 900px. "New tip" is the primary button of the list;
the empty list offers "Create the first tip" instead and shows no filters. The
filters sit in a white card (search, status and skill), stacked under 1024px
and in one row from there. Each tip is a white card with a 72x96px thumbnail
(radius 12px; a `line-light` box that says so when there is none), its status
badge, the title, skill and level ("Unclassified" when missing), the date and a
warning when it has no English title. The whole card is tappable and takes the focus
ring. Status badge:
`brand-mist` draft, `brand-lime` published, `brand-indigo` with `brand-mist`
text scheduled, `brand-night` with `brand-mist` text retired, always naming the
state. "New tip" is up to 640px wide.

**Bunny import** (ticket #155; sample at `/dev/tips-panel?estado=importar`,
`importar-vacio`, `importar-error`, `importar-hecho`, `importar-sin-elegir`,
`importar-filtrado` and `importar-sin-resultados`). Over the list, a white
filter card like the tip list's (search, orientation, status, order) and a
count line. Each video also shows its upload date, when Bunny gives one
(ticket #193). With filters and no match, a white card says so and offers to
clear them. The tip list offers "Import from Bunny" as a secondary button
next to "New tip" (and next to "Create the first tip").
Each video is a white card that is one big checkbox label: native 20px
checkbox, 72x96px thumbnail, title, duration and orientation. A card has a 2px
border: transparent, `line-light` on hover, `brand-indigo` while pressed,
`brand-night` when checked, and it takes the focus ring. A video Bunny has not
finished (or failed) keeps its checkbox disabled, with a `brand-mist` status
badge and a line that says why. "Import selected" is the only primary button,
under the list, with its errors above it. After a submit that reloads the page
(no JavaScript) the error goes over the list instead. The result goes over the list in a
white card (lime confirmation, the titles already imported, a link to the
drafts) and takes the focus.

**Tip editor** (ticket #154; sample at `/dev/tips-panel?estado=borrador`,
`editor-errores`, `publicado` and `programado`). Up to 900px, one column of
white cards: status (badge, what it means, featured mark, "Retire" and
"Feature" as secondary buttons), video (thumbnail 90x160px, or 160x90px when
horizontal, with status, duration and orientation), texts in language tabs, and
classification and publishing (skill and level side by side from 640px). The
address field turns `line-light` and read-only after the first publication. On a
draft or retired tip "Publish" is the primary button and saving is secondary; on
a published or scheduled one "Save changes" is primary; under 390px the two
buttons stack. A publish rejection marks
each field and gives the video card a 2px `brand-red-deep` border.

**Language tabs** (the FAQ editor). Pills of at least 44px with the language
name and, below it in 12px, whether it has a translation and whether it has
errors. Selected: `brand-night` background, `brand-mist` text. Idle: 2px
`brand-night` border; hover `line-light`; pressed `brand-indigo` with
`brand-mist` text. On phones each tab takes the whole width. Arrow keys, Home and End move between
tabs. Without JavaScript there are no tabs: every language is shown, one under
the other, with its name as a heading.

**Tips listing** (ticket #158; `src/components/tips/`; sample at `/dev/tips`).
Drawn in `Tips.png`; dark zone. The page title is Anton 80px, 144px from 1024px,
with the count under it (18px, 20px from 768px, `ink-muted`). Search: an eyebrow
label over a 52px `brand-indigo` pill with a 44px submit button holding the
magnifier; hover is an inner 2px `brand-lime` ring and the focus ring goes around
the pill. Fundamental filters: 44px pills, `brand-indigo`, the current one
`brand-lime` with `brand-night` text; under 768px one row that scrolls sideways.
Level filter: one `brand-indigo` pill holding four options, the current one
`brand-mist`. Both filters stick to the top from 1280px. Latest video: a
`brand-indigo` panel with a 220px 9:16 thumbnail, a `brand-red` tag and the title
in Anton 36px, 56px from 768px; stacked under 768px. Cards: 9:16 thumbnail with
the fundamental top left and the duration bottom right as `brand-night` tags,
title 700 16px and level 14px `ink-muted`; 2 columns, 4 from 768px, 6 from
1024px. Hover turns the title `brand-lime`. "Load more tips" is a secondary
button; if loading fails, the cards stay and a `brand-red` message with an icon
appears under the button.

**Tip page** (ticket #159; `src/components/tips/tip-*.tsx`; sample at
`/dev/tip`). Drawn in `Tip.png` and `TipMovil.png`; dark zone. Breadcrumb in
14px `ink-muted`. The player is a radius 24px frame, 9:16 or 16:9, with the
thumbnail and a 72px `brand-lime` circle; the whole frame is the play button
and its focus ring goes inside. While
the video loads, a spinning ring takes the circle's place; if it cannot load,
the play button comes back with a message in a `brand-indigo` box: under the
frame when the video is horizontal, inside the frame and below the circle when
it is vertical (a 9:16 frame fills a phone screen). Vertical: a 300px player column from 768px with
the texts beside it. Horizontal: video and texts 3:2 from 1024px. Under the
player, "Previous", "Tip 3 of N" and "Next". Chips: skill `brand-lime`, level
outlined in `ink-muted`. Title Anton 44px, 56px from 768px, and from 1024px
80px (vertical) or 56px (horizontal). Keys: Anton `brand-red` numbers; under
768px each one is a `brand-indigo` card. "Common mistake" and "Practice it":
`brand-indigo` cards. Related tips: a `brand-indigo` band, 2 columns, 5 from
768px and 6 from 1024px, each with its number as a tag. Promo: a box with a 2px
`brand-red` border.

**Emails** (ticket #164; `src/lib/email/`; sample at `/dev/correos`). Drawn in
`Correos.png`. Table layout with inline styles, so no CSS variables: the colors
are read from the `@theme` of `src/app.css` (`email-theme.ts`). A white card up
to 600px, radius 16px, on a `brand-mist` background with 24px above and below
and 12px at the sides. From top to bottom: the wordmark (22px high) on
`brand-night`, padding 20px 28px; the title band, padding 28px, title in Anton
40px uppercase with line height 1.15 (looser than the mockup: at 0.95 the
accents of a wrapped title run into the line above); the content, padding 28px,
Archivo 16px with line height 1.6 and 14px between paragraphs; at most one
button, 24px under the text (pill, `brand-red`, `brand-night` 700, padding 14px
28px); and the footer on `line-light`, `ink-subtle` 13px, with underlined links
for WhatsApp, Instagram and TikTok. Band variants: lime (`brand-lime`), red
(`brand-red`), both with `brand-night` text; night (`brand-night` with
`brand-mist` text); light (`brand-mist` with `brand-night` text). No web fonts
are loaded: a client without Anton or Archivo shows Impact and Arial.

## Mandatory component states

Every interactive component ships with ALL of: default, hover, focus-visible
(a 3px `brand-lime` ring with 3px offset; on light zones the ring is
`brand-night`; never `outline: none` without replacement), active, disabled.
Every data view ships with: loading, empty (with helpful message + action),
error (with retry), and long-content (text 3× expected length must not break
layout).

## Responsive

Breakpoints to verify: **360px** (smallest supported, NFR-007), **390px**
(mobile mockups), **768px** (tablet), **1440px** (desktop mockups). Rules: no
horizontal scroll at any breakpoint; touch targets ≥ 44×44px on mobile, 48px
in the mobile menu (FR-002); primary action reachable without scrolling on
mobile when feasible.

To compare against a mockup, use its capture conditions: desktop at 1440px,
scale 1; mobile at 390px, scale 2; full page.

## Accessibility (hard requirements; axe-core enforces most)

Target: WCAG 2.2 AA (NFR-006).

- Contrast per the color rules above.
- Every input has a label; every image has alt; icon-only buttons have
  aria-label.
- Fully keyboard-navigable; logical tab order; focus trapped in modals;
  Escape closes menus and modals.
- No information conveyed by color alone.
- Images reserve their space (width and height set) so the page does not
  jump (FR-123).

## Heuristic review questions (ui-reviewer, no-mockup mode)

1. Is there exactly ONE clear primary action per screen?
2. Do all spacings come from the scale, and do equal relationships have equal
   spacing?
3. Is everything that can be aligned actually aligned (edges, baselines)?
4. Is the visual hierarchy right? Is the most important element also the
   most prominent?
5. Do all mandatory states exist and look intentional?
6. At 360px and 390px: no overflow, no horizontal scroll, targets ≥ 44px?
7. Does any text truncate, overlap or escape its container with real-length
   content?
8. Would this screen look coherent placed next to the mockups in
   `docs/mockups/` (same tokens, same radius per element kind, same spacing
   rhythm, Anton only for titles)?
