import type { ReactElement } from "react";
import { Link } from "react-router";

import { TIP_DATE_LABEL_KEYS, type TipRowView } from "~/lib/admin/tips";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useLanguage } from "~/lib/i18n/use-language";
import { TIP_FUNDAMENTAL_NAME_KEYS, TIP_LEVEL_NAME_KEYS } from "~/lib/tips";

import { TRANSITION_STYLES } from "../../pressable-styles";
import {
  TipClassifyForm,
  type TipClassifyFormProps,
} from "./tip-classify-form";
import { TipStateBadge } from "./tip-state-badge";

const THUMBNAIL_WIDTH = 72;
const THUMBNAIL_HEIGHT = 96;
const THUMBNAIL_STYLES = "h-24 w-[72px] shrink-0 rounded-control";
// El enlace cubre toda la tarjeta: esa es la zona que se toca. El relleno le
// da 44 px de alto y el margen lo descuenta, para que un título de una línea
// quede a la misma distancia que uno de varias.
const TITLE_LINK_STYLES = `-my-2.5 inline-block py-2.5 text-brand-night no-underline hovered:underline pressed:text-brand-indigo focus-visible:outline-none after:absolute after:inset-0 after:rounded-card ${TRANSITION_STYLES}`;

// El anillo de foco del enlace se pinta en lo que se abre al tocarlo.
const SUMMARY_STYLES =
  "relative flex min-w-0 gap-3 rounded-card has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-3 has-[a:focus-visible]:outline-brand-night md:gap-4";
const CARD_STYLES = "rounded-card bg-surface-light p-4 md:p-5";

// El título va al lado: la miniatura es decorativa y su `alt` queda vacío.
function Thumbnail({ url }: { readonly url: string | null }): ReactElement {
  const translate = useTranslate();
  if (url === null) {
    return (
      <span
        className={`flex items-center justify-center bg-line-light p-1 text-center text-[11px] leading-[1.3] font-bold text-ink-subtle ${THUMBNAIL_STYLES}`}
      >
        {translate("panel.tips.noThumbnail")}
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      width={THUMBNAIL_WIDTH}
      height={THUMBNAIL_HEIGHT}
      loading="lazy"
      className={`bg-brand-indigo object-cover ${THUMBNAIL_STYLES}`}
    />
  );
}

function Classification({
  fundamental,
  level,
}: Pick<TipRowView, "fundamental" | "level">): ReactElement {
  const translate = useTranslate();
  const unclassified = translate("panel.tips.unclassified");
  const fields = [
    {
      label: translate("panel.tips.field.fundamental"),
      value:
        fundamental === null
          ? unclassified
          : translate(TIP_FUNDAMENTAL_NAME_KEYS[fundamental]),
    },
    {
      label: translate("panel.tips.field.level"),
      value:
        level === null ? unclassified : translate(TIP_LEVEL_NAME_KEYS[level]),
    },
  ];
  return (
    <dl className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[14px] leading-[1.5]">
      {fields.map(({ label, value }) => (
        <div key={label} className="flex gap-1">
          <dt className="text-ink-subtle">{label}:</dt>
          <dd className="m-0 font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Summary({
  row,
  className = "",
}: {
  readonly row: TipRowView;
  readonly className?: string;
}): ReactElement {
  const translate = useTranslate();
  const language = useLanguage();
  // El título es el español: en el panel en inglés se marca su idioma.
  const titleLanguage =
    row.title === null || language === "es" ? undefined : "es";
  return (
    <div className={`${SUMMARY_STYLES} ${className}`}>
      <Thumbnail url={row.thumbnailUrl} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <TipStateBadge state={row.state} />
        <h2 className="m-0 max-w-full text-[17px] leading-[24px] font-bold [overflow-wrap:anywhere]">
          <Link
            to={getPanelPath("adminTip", language, { tipId: row.id })}
            lang={titleLanguage}
            className={TITLE_LINK_STYLES}
          >
            {row.title ?? translate("panel.tips.untitled")}
          </Link>
        </h2>
        {/* Con selectores, la clasificación ya se ve en ellos. */}
        {row.classify === undefined ? (
          <Classification fundamental={row.fundamental} level={row.level} />
        ) : null}
        <p className="m-0 text-[13px] leading-[1.5] text-ink-subtle">
          {translate(TIP_DATE_LABEL_KEYS[row.dateKind])}{" "}
          <time dateTime={row.dateTime}>{row.date}</time>
        </p>
        {row.isMissingEnglish ? (
          <p className="m-0 flex items-start gap-2 text-[14px] leading-[1.5] font-semibold">
            <span aria-hidden="true">⚠</span>
            {translate("panel.tips.missingEnglish")}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Un tip de la lista. Su resumen abre la dirección de edición; en la lista
 * de borradores trae además su formulario. */
export function TipListItem({
  row,
  ...form
}: Omit<TipClassifyFormProps, "row"> & {
  readonly row: TipRowView;
}): ReactElement {
  const { classify } = row;
  if (classify === undefined) {
    return (
      <li data-tip-row={row.id} className="flex flex-col">
        <Summary row={row} className={CARD_STYLES} />
      </li>
    );
  }
  return (
    <li
      id={`tip-${row.id}`}
      data-tip-row={row.id}
      className={`flex min-w-0 flex-col gap-4 ${CARD_STYLES}`}
    >
      <Summary row={row} />
      <TipClassifyForm row={{ ...row, classify }} {...form} />
    </li>
  );
}
