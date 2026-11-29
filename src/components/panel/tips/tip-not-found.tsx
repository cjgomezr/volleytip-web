import type { ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";

import { RecordNotFound } from "../record-not-found";

/** El 404 de un tip que no existe, dentro de la cáscara. Lo elige el límite
 * de `shell-layout.tsx`. */
export function TipNotFound(): ReactElement {
  const translate = useTranslate();
  return (
    <RecordNotFound
      title={translate("panel.tips.notFound.title")}
      details={translate("panel.tips.notFound.details")}
      backLabel={translate("panel.tips.back")}
      listPage="adminTips"
    />
  );
}
