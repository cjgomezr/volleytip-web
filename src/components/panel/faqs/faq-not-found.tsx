import type { ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";

import { RecordNotFound } from "../record-not-found";

/**
 * El 404 de una pregunta que no existe, dentro de la cáscara. Lo elige el
 * límite de `shell-layout.tsx`; los demás fallos de las preguntas usan la
 * pantalla de fallo del panel.
 */
export function FaqNotFound(): ReactElement {
  const translate = useTranslate();
  return (
    <RecordNotFound
      title={translate("panel.faqs.notFound.title")}
      details={translate("panel.faqs.notFound.details")}
      backLabel={translate("panel.faqs.editor.back")}
      listPage="adminFaqs"
    />
  );
}
