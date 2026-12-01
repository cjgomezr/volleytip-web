import type { ComponentType, ReactElement, ReactNode } from "react";
import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useParams,
  useRouteError,
  useRouteLoaderData,
} from "react-router";

import { FaqNotFound } from "~/components/panel/faqs/faq-not-found";
import { MessageErrorBoundary } from "~/components/panel/messages/message-error";
import { PanelFailure } from "~/components/panel/panel-failure";
import { PanelShell } from "~/components/panel/panel-shell";
import { RootError } from "~/components/root-error";
import { ReplyTemplateNotFound } from "~/components/panel/reply-templates/reply-template-not-found";
import { TeamNotFound } from "~/components/panel/team/team-not-found";
import { TipNotFound } from "~/components/panel/tips/tip-not-found";
import { ADMIN_MODULES } from "~/lib/admin/modules";
import { getPanelPath } from "~/lib/i18n/panel-pages";
import { useLanguage } from "~/lib/i18n/use-language";
import { isFaqPath } from "~/lib/panel/faq-path";
import { findPanelNotFound } from "~/lib/panel/panel-not-found";
import { isReplyTemplatePath } from "~/lib/panel/reply-template-path";
import { isTeamPath } from "~/lib/panel/team-path";
import { isTipPath } from "~/lib/panel/tip-path";

import type { loader as memberLoader } from "./member-layout";

/** La cáscara es de los admin: el staff no la tiene (decisión 11 del PRD de
 * W10a). Sus datos los carga `member-layout.tsx`, que solo responde a quien
 * pasó la guardia. Sin ellos se pinta `bare`. */
function InPanel({
  children,
  bare = children,
}: {
  readonly children: ReactNode;
  readonly bare?: ReactNode;
}): ReactNode {
  const language = useLanguage();
  const panel = useRouteLoaderData<typeof memberLoader>(
    "routes/panel/member-layout",
  );
  if (panel?.view !== "admin") return bare;
  return (
    <PanelShell
      modules={ADMIN_MODULES}
      member={panel.member}
      pendingCounts={panel.pendingCounts}
      isMaintenanceOn={panel.isMaintenanceOn}
      morePath={getPanelPath("adminMore", language)}
      languageAction={getPanelPath("adminLanguage", language)}
    >
      {children}
    </PanelShell>
  );
}

export default function PanelShellLayout(): ReactElement {
  return (
    <InPanel>
      <Outlet />
    </InPanel>
  );
}

const NOT_FOUND_STATUS = 404;

// El 404 de un mensaje, de una pregunta, de una plantilla, de un tip o de
// un miembro que no existe.
// El del panel (quien dejó de ser del equipo) trae sus propios datos.
function isMissingRecord(error: unknown): boolean {
  return (
    isRouteErrorResponse(error) &&
    error.status === NOT_FOUND_STATUS &&
    findPanelNotFound(error) === undefined
  );
}

// La pantalla de "no existe" de cada sección, según la dirección.
const MISSING_SCREENS = [
  { isAt: isFaqPath, Screen: FaqNotFound },
  { isAt: isReplyTemplatePath, Screen: ReplyTemplateNotFound },
  { isAt: isTeamPath, Screen: TeamNotFound },
  { isAt: isTipPath, Screen: TipNotFound },
] as const;

interface FailureScreenProps {
  readonly error: unknown;
  readonly isMessageRoute: boolean;
  /** La de un registro que no existe, si el fallo es ese. */
  readonly MissingScreen: ComponentType | undefined;
}

function FailureScreen({
  error,
  isMessageRoute,
  MissingScreen,
}: FailureScreenProps): ReactElement {
  if (isMessageRoute) return <MessageErrorBoundary />;
  if (MissingScreen) return <MissingScreen />;
  return <PanelFailure error={error} />;
}

/**
 * Un fallo inesperado de una pantalla se pinta dentro del panel. Una
 * respuesta de ruta (el 404 del panel, la de la guardia) es una decisión de
 * la app y sale como siempre, sin la cáscara. Los errores de un mensaje y la
 * pregunta o el tip que no existen tienen su pantalla. Hay un solo límite
 * para todo el panel: un envío hecho con `fetcher` falla en el límite de
 * quien lo envió, y uno propio en la ruta del mensaje o de la pregunta
 * atraparía también las respuestas de la guardia. Por eso mismo las
 * preguntas, las plantillas, el equipo y los tips se reconocen por la
 * dirección: los botones de una lista envían desde ella, que no trae el id.
 */
export function ErrorBoundary(): ReactNode {
  const error = useRouteError();
  const isMessageRoute = useParams().messageId !== undefined;
  const { pathname } = useLocation();
  const section = MISSING_SCREENS.find(({ isAt }) => isAt(pathname));
  const isOwnMissing =
    (isMessageRoute || section !== undefined) && isMissingRecord(error);
  if (isRouteErrorResponse(error) && !isOwnMissing) {
    return <RootError error={error} />;
  }
  const failure = (
    <FailureScreen
      error={error}
      isMessageRoute={isMessageRoute}
      MissingScreen={isOwnMissing ? section?.Screen : undefined}
    />
  );
  return (
    <InPanel
      bare={
        <main
          data-zone="light"
          className="min-h-screen bg-brand-mist px-4 py-12 text-brand-night [color-scheme:light] md:px-8"
        >
          {failure}
        </main>
      }
    >
      {failure}
    </InPanel>
  );
}
