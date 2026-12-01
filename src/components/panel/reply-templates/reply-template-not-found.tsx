import type { ReactElement } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";

import { RecordNotFound } from "../record-not-found";

/**
 * El 404 de una plantilla que no existe, dentro de la cáscara. Lo elige el
 * límite de `shell-layout.tsx`; los demás fallos de las plantillas usan la
 * pantalla de fallo del panel.
 */
export function ReplyTemplateNotFound(): ReactElement {
  const translate = useTranslate();
  return (
    <RecordNotFound
      title={translate("panel.replyTemplates.notFound.title")}
      details={translate("panel.replyTemplates.notFound.details")}
      backLabel={translate("panel.replyTemplates.editor.back")}
      listPage="adminReplyTemplates"
    />
  );
}
