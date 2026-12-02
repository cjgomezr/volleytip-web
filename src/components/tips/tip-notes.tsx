import type { ReactElement } from "react";

import { langFor } from "~/lib/i18n/lang-for";
import type { Language } from "~/lib/i18n/languages";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import type { TipDetail } from "~/lib/tip-detail.server";

interface Note {
  readonly headingKey: Extract<
    MessageKey,
    "tips.commonError" | "tips.practice"
  >;
  readonly text: string;
  readonly textLanguage: Language;
  readonly isWarning: boolean;
}

function toNotes({ text, textLanguages }: TipDetail): Note[] {
  const notes: Note[] = [];
  if (text.commonError !== null) {
    notes.push({
      headingKey: "tips.commonError",
      text: text.commonError,
      textLanguage: textLanguages.commonError,
      isWarning: true,
    });
  }
  if (text.practice !== null) {
    notes.push({
      headingKey: "tips.practice",
      text: text.practice,
      textLanguage: textLanguages.practice,
      isWarning: false,
    });
  }
  return notes;
}

function NoteHeading({
  headingKey,
  isWarning,
}: Pick<Note, "headingKey" | "isWarning">): ReactElement {
  const translate = useTranslate();
  return (
    <>
      {isWarning ? (
        <span aria-hidden="true" className="mr-2 text-brand-red">
          ✕
        </span>
      ) : null}
      {translate(headingKey)}
    </>
  );
}

const HEADING_STYLES = "text-[12px] font-bold tracking-[0.12em] uppercase";

// En celular la nota va plegada en un `<details>`, que abre al tocarlo y
// funciona sin JavaScript. Un `<details>` no puede quedar abierto a la fuerza
// en pantallas anchas, así que ahí se pinta la sección abierta de siempre y
// la otra versión se oculta.
function NoteCard({
  note,
  language,
}: {
  readonly note: Note;
  readonly language: Language;
}): ReactElement {
  const { headingKey, text, textLanguage, isWarning } = note;
  const body = (
    <p
      lang={langFor(textLanguage, language)}
      className="mt-2.5 mb-0 text-[16px] leading-[1.5] break-words"
    >
      {text}
    </p>
  );
  return (
    <>
      <details className="rounded-card border-2 border-brand-indigo bg-brand-night p-0 md:hidden">
        <summary
          className={`${HEADING_STYLES} flex min-h-11 cursor-pointer items-center px-4 py-3`}
        >
          <NoteHeading headingKey={headingKey} isWarning={isWarning} />
        </summary>
        <div className="px-4 pb-4">{body}</div>
      </details>
      <section className="rounded-card bg-brand-indigo p-5 max-md:hidden">
        <h2 className={`m-0 ${HEADING_STYLES}`}>
          <NoteHeading headingKey={headingKey} isWarning={isWarning} />
        </h2>
        {body}
      </section>
    </>
  );
}

/** "Error común" y "Practícalo", los que el tip tenga. Sin ninguno no pinta
 * nada. */
export function TipNotes({
  tip,
  language,
  className,
}: {
  readonly tip: TipDetail;
  readonly language: Language;
  readonly className: string;
}): ReactElement | null {
  const notes = toNotes(tip);
  if (notes.length === 0) return null;
  return (
    <div
      data-tip-notes
      className={`grid grid-cols-1 content-start gap-4 md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))] ${className}`}
    >
      {notes.map((note) => (
        <NoteCard key={note.headingKey} note={note} language={language} />
      ))}
    </div>
  );
}
