import type { ReactElement } from "react";
import { data } from "react-router";

import { PanelShell } from "~/components/panel/panel-shell";
import { TipEditorScreen } from "~/components/panel/tips/tip-editor-screen";
import { TipImportScreen } from "~/components/panel/tips/tip-import-screen";
import { TipListScreen } from "~/components/panel/tips/tip-list-screen";
import { TipNewScreen } from "~/components/panel/tips/tip-new-screen";
import { ADMIN_MODULES, type AdminModule } from "~/lib/admin/modules";
import {
  buildSampleTips,
  SAMPLE_TIPS_STATES,
  type SampleTips,
} from "~/lib/admin/sample-tips";
import { serverEnv } from "~/lib/env.server";
import { getRequestLanguage } from "~/lib/i18n/languages";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useLanguage } from "~/lib/i18n/use-language";

import type { Route } from "./+types/dev-panel-tips";

// Pinta la lista, "Nuevo tip", el editor y el importador en cada estado, sin
// sesión ni base, para capturarlos en Playwright con `?estado=` y uno de:
// lista, vacia, sin-resultados, borradores, borradores-guardado,
// borradores-rechazo, borradores-publicado, nuevo, errores, borrador, editor-errores,
// publicado, programado, importar, importar-vacio, importar-error,
// importar-hecho, importar-sin-elegir, importar-filtrado o
// importar-sin-resultados. Solo pinta: sus formularios apuntan
// al panel de verdad. En producción responde 404.
const NOT_FOUND_STATUS = 404;
const STATE_PARAM = "estado";

export function loader({ request }: Route.LoaderArgs): SampleTips {
  if (serverEnv.appEnv === "production") {
    throw data(null, { status: NOT_FOUND_STATUS });
  }
  const asked = new URL(request.url).searchParams.get(STATE_PARAM) ?? "lista";
  const state = SAMPLE_TIPS_STATES.find((candidate) => candidate === asked);
  if (state === undefined) throw data(null, { status: NOT_FOUND_STATUS });
  return buildSampleTips(state, getRequestLanguage(request));
}

// El menú real, con "Tips" apuntando aquí para que salga marcado.
const SAMPLE_MENU: readonly AdminModule[] = ADMIN_MODULES.map((module) =>
  module.id === "tips"
    ? {
        ...module,
        page: {
          id: "sample-tips",
          file: "routes/dev-panel-tips.tsx",
          path: "dev/tips-panel",
        },
      }
    : module,
);

function SampleScreen({
  sample,
}: {
  readonly sample: SampleTips;
}): ReactElement {
  switch (sample.screen) {
    case "list":
      return <TipListScreen {...sample.view} initialOutcome={sample.outcome} />;
    case "new":
      return <TipNewScreen initialOutcome={sample.outcome} />;
    case "import":
      return (
        <TipImportScreen view={sample.view} initialOutcome={sample.outcome} />
      );
    case "editor":
      return (
        // Cambiar de estado vuelve a montar el formulario con sus textos.
        <TipEditorScreen
          key={sample.view.slug}
          {...sample.view}
          initialOutcome={sample.outcome}
        />
      );
  }
}

export default function DevPanelTips({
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
      <SampleScreen sample={loaderData} />
    </PanelShell>
  );
}

export function meta(): Route.MetaDescriptors {
  return [{ name: "robots", content: "noindex" }];
}
