import type { ReactElement } from "react";
import { data } from "react-router";

import { PanelShell } from "~/components/panel/panel-shell";
import { ReplyTemplateEditorScreen } from "~/components/panel/reply-templates/reply-template-editor-screen";
import { ReplyTemplateListScreen } from "~/components/panel/reply-templates/reply-template-list-screen";
import { ADMIN_MODULES, type AdminModule } from "~/lib/admin/modules";
import {
  buildSampleReplyTemplates,
  SAMPLE_REPLY_TEMPLATE_STATES,
  type SampleReplyTemplates,
} from "~/lib/admin/sample-reply-templates";
import { serverEnv } from "~/lib/env.server";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useLanguage } from "~/lib/i18n/use-language";

import type { Route } from "./+types/dev-reply-templates";

// Pinta la lista y el editor de las plantillas de respuesta en cada estado,
// sin sesión ni base, para capturarlos en Playwright:
// `?estado=lista|vacia|nueva|editor|errores`. Solo pinta: sus formularios
// apuntan al panel de verdad. En producción responde 404.
const NOT_FOUND_STATUS = 404;
const STATE_PARAM = "estado";

export function loader({ request }: Route.LoaderArgs): SampleReplyTemplates {
  if (serverEnv.appEnv === "production") {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  const asked = new URL(request.url).searchParams.get(STATE_PARAM) ?? "lista";
  const state = SAMPLE_REPLY_TEMPLATE_STATES.find(
    (candidate) => candidate === asked,
  );
  if (state === undefined) throw data(null, { status: NOT_FOUND_STATUS });
  return buildSampleReplyTemplates(state);
}

// El menú real, con "Plantillas de respuesta" apuntando aquí para que salga
// marcado.
const SAMPLE_MENU: readonly AdminModule[] = ADMIN_MODULES.map((module) =>
  module.id === "reply-templates"
    ? {
        ...module,
        page: {
          id: "sample-reply-templates",
          file: "routes/dev-reply-templates.tsx",
          path: "dev/plantillas",
        },
      }
    : module,
);

export default function DevReplyTemplates({
  loaderData,
}: Route.ComponentProps): ReactElement {
  const language = useLanguage();
  return (
    <PanelShell
      modules={SAMPLE_MENU}
      member={{ displayName: "Andrés Gómez", role: "admin" }}
      pendingCounts={{ messages: 3 }}
      isMaintenanceOn={false}
      morePath={getPanelPath("adminMore", language)}
      languageAction={getPanelPath("adminLanguage", language)}
    >
      {loaderData.screen === "list" ? (
        <ReplyTemplateListScreen {...loaderData.view} />
      ) : (
        <ReplyTemplateEditorScreen
          {...loaderData.view}
          initialOutcome={loaderData.outcome}
        />
      )}
    </PanelShell>
  );
}

export function meta(): Route.MetaDescriptors {
  return [{ name: "robots", content: "noindex" }];
}
