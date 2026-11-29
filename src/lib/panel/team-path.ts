import type { PanelPageId } from "../i18n/panel-pages";
import { buildSectionMatcher } from "./section-path";

const TEAM_PAGES: readonly PanelPageId[] = [
  "adminTeam",
  "adminTeamInvite",
  "adminTeamRole",
  "adminTeamDeactivate",
  "adminTeamActivate",
];

/** Dice si la dirección es del equipo del panel, en cualquier idioma. */
export const isTeamPath = buildSectionMatcher(TEAM_PAGES);
