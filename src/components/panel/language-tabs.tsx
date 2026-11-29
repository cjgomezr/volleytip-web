import {
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { useTranslate } from "~/lib/i18n/translations-context";
import { useIsHydrated } from "~/lib/use-is-hydrated";

import { TRANSITION_STYLES } from "../pressable-styles";

const TAB_STYLES = `flex min-h-11 flex-col items-center justify-center rounded-pill border-2 border-brand-night px-5 py-1 text-center max-sm:w-full pressed:border-brand-indigo pressed:bg-brand-indigo pressed:text-brand-mist focused:outline-brand-night ${TRANSITION_STYLES}`;
const SELECTED_TAB_STYLES = "bg-brand-night text-brand-mist";
const IDLE_TAB_STYLES = "bg-transparent text-brand-night hovered:bg-line-light";

export interface TabLanguage {
  readonly code: string;
  readonly name: string;
  readonly isDefault: boolean;
  /** Tiene texto guardado. */
  readonly isTranslated: boolean;
}

interface Rejection {
  /** El envío rechazado, si lo hay: uno nuevo vuelve a elegir pestaña. */
  readonly rejected: object | undefined;
  readonly hasErrors: (code: string) => boolean;
}

function firstWithErrors(
  languages: readonly TabLanguage[],
  { hasErrors }: Rejection,
): string | undefined {
  return languages.find(({ code }) => hasErrors(code))?.code;
}

/** La pestaña elegida. Un envío rechazado abre la primera que tenga errores,
 * salvo que la elegida ya los tenga. */
function useSelectedTab(
  languages: readonly TabLanguage[],
  rejection: Rejection,
): readonly [string, (code: string) => void] {
  const [selected, setSelected] = useState(
    () =>
      firstWithErrors(languages, rejection) ??
      languages.find(({ isDefault }) => isDefault)?.code ??
      "",
  );
  const [seen, setSeen] = useState(rejection.rejected);
  if (seen !== rejection.rejected) {
    setSeen(rejection.rejected);
    const wanted = firstWithErrors(languages, rejection);
    if (wanted !== undefined && !rejection.hasErrors(selected)) {
      setSelected(wanted);
    }
  }
  return [selected, setSelected];
}

// Las flechas, Inicio y Fin, como pide el patrón de pestañas de WAI-ARIA.
function findKeyTarget(key: string, index: number, count: number): number {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  return key === "End" ? count - 1 : -1;
}

/** Cómo se dice que un idioma tiene o no tiene texto. */
export interface TabMarks {
  readonly translated: string;
  readonly notTranslated: string;
}

interface TabListProps {
  readonly idPrefix: string;
  readonly languages: readonly TabLanguage[];
  readonly selected: string;
  readonly marks: TabMarks;
  readonly hasErrors: Rejection["hasErrors"];
  readonly onSelect: (code: string) => void;
}

function TabList({
  idPrefix,
  languages,
  selected,
  marks,
  hasErrors,
  onSelect,
}: TabListProps): ReactElement {
  const translate = useTranslate();
  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    const target = languages[findKeyTarget(event.key, index, languages.length)];
    if (target === undefined) return;
    event.preventDefault();
    onSelect(target.code);
    document.getElementById(`${idPrefix}-tab-${target.code}`)?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label={translate("panel.languageTabs.label")}
      className="flex flex-wrap gap-2"
    >
      {languages.map(({ code, name, isTranslated }, index) => (
        <button
          key={code}
          id={`${idPrefix}-tab-${code}`}
          type="button"
          role="tab"
          aria-selected={code === selected}
          aria-controls={`${idPrefix}-panel-${code}`}
          tabIndex={code === selected ? 0 : -1}
          onClick={() => onSelect(code)}
          onKeyDown={(event) => handleKeyDown(event, index)}
          className={`${TAB_STYLES} ${code === selected ? SELECTED_TAB_STYLES : IDLE_TAB_STYLES}`}
        >
          <span className="text-[16px] font-bold">{name}</span>
          <span className="text-[12px]">
            <span aria-hidden="true">{isTranslated ? "✓ " : "— "}</span>
            {isTranslated ? marks.translated : marks.notTranslated}
            {hasErrors(code) ? (
              <>
                {" · "}
                <span aria-hidden="true">⚠ </span>
                {translate("panel.languageTabs.hasErrors")}
              </>
            ) : null}
          </span>
        </button>
      ))}
    </div>
  );
}

interface LanguageTabsProps<Language extends TabLanguage> extends Rejection {
  /** Distingue los ids de las pestañas de este editor. */
  readonly idPrefix: string;
  readonly languages: readonly Language[];
  readonly marks: TabMarks;
  /** Los campos de un idioma. */
  readonly children: (language: Language) => ReactNode;
}

/**
 * Los campos de cada idioma activo, en pestañas. Sin JavaScript no hay quién
 * las cambie: se ven todos, uno debajo del otro. Los campos de una pestaña
 * oculta se envían igual.
 */
export function LanguageTabs<Language extends TabLanguage>({
  idPrefix,
  languages,
  marks,
  rejected,
  hasErrors,
  children,
}: LanguageTabsProps<Language>): ReactElement {
  const isHydrated = useIsHydrated();
  const [selected, setSelected] = useSelectedTab(languages, {
    rejected,
    hasErrors,
  });
  return (
    <div className="mt-4">
      {isHydrated ? (
        <TabList
          idPrefix={idPrefix}
          languages={languages}
          selected={selected}
          marks={marks}
          hasErrors={hasErrors}
          onSelect={setSelected}
        />
      ) : null}
      {languages.map((language) => (
        <div
          key={language.code}
          id={`${idPrefix}-panel-${language.code}`}
          role={isHydrated ? "tabpanel" : undefined}
          aria-labelledby={
            isHydrated ? `${idPrefix}-tab-${language.code}` : undefined
          }
          hidden={isHydrated && language.code !== selected}
          className="mt-4"
        >
          {isHydrated ? null : (
            <h2 className="mt-0 mb-3 text-[13px] font-bold tracking-[0.08em] uppercase">
              {language.name}
            </h2>
          )}
          {children(language)}
        </div>
      ))}
    </div>
  );
}
