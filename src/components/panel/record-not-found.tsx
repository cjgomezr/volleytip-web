import type { ReactElement } from "react";
import { Link } from "react-router";

import { getPanelPath, type PanelPageId } from "~/lib/i18n/panel-pages";
import { useLanguage } from "~/lib/i18n/use-language";

import { CARD_STYLES, TEXT_LINK_STYLES } from "./messages/message-styles";
import { PanelHeading } from "./panel-heading";

interface RecordNotFoundProps {
  readonly title: string;
  readonly details: string;
  readonly backLabel: string;
  /** La lista a la que vuelve. */
  readonly listPage: PanelPageId;
}

/** El 404 de un registro que no existe, dentro de la cáscara. */
export function RecordNotFound({
  title,
  details,
  backLabel,
  listPage,
}: RecordNotFoundProps): ReactElement {
  const listPath = getPanelPath(listPage, useLanguage());
  return (
    <div className="max-w-[640px]">
      <PanelHeading title={title} isLongTitle />
      <div className={`mt-5 ${CARD_STYLES}`}>
        <p className="m-0 leading-[1.5]">{details}</p>
        <div className="mt-2 flex flex-wrap gap-x-6">
          <Link to={listPath} className={TEXT_LINK_STYLES}>
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
