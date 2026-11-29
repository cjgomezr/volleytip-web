import type { ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";

import { RecordNotFound } from "../record-not-found";

/**
 * El 404 de alguien que no está en el equipo, dentro de la cáscara. Lo elige
 * el límite de `shell-layout.tsx`; los demás fallos del equipo usan la
 * pantalla de fallo del panel.
 */
export function TeamNotFound(): ReactElement {
  const translate = useTranslate();
  return (
    <RecordNotFound
      title={translate("panel.team.notFound.title")}
      details={translate("panel.team.notFound.details")}
      backLabel={translate("panel.team.back")}
      listPage="adminTeam"
    />
  );
}
