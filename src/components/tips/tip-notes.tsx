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
  const translate = useTranslate();
  const notes = toNotes(tip);
  if (notes.length === 0) return null;
  return (
    <div
      data-tip-notes
      className={`grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] content-start gap-4 ${className}`}
    >
      {notes.map(({ headingKey, text, textLanguage, isWarning }) => (
        <section key={headingKey} className="rounded-card bg-brand-indigo p-5">
          <h2 className="m-0 text-[12px] font-bold tracking-[0.12em] uppercase">
            {isWarning ? (
              <span aria-hidden="true" className="mr-2 text-brand-red">
                ✕
              </span>
            ) : null}
            {translate(headingKey)}
          </h2>
          <p
            lang={langFor(textLanguage, language)}
            className="mt-2.5 mb-0 text-[16px] leading-[1.5] break-words"
          >
            {text}
          </p>
        </section>
      ))}
    </div>
  );
}
