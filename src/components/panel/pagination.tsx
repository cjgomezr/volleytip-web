import type { ReactElement } from "react";
import { Link } from "react-router";

import { getButtonLinkClassName } from "../button";

interface PanelPaginationProps {
  /** El nombre de la navegación. */
  readonly label: string;
  /** En qué página se está. */
  readonly status: string;
  readonly previousLabel: string;
  readonly nextLabel: string;
  /** Sin dirección no hay enlace. */
  readonly previousHref?: string | null;
  readonly nextHref?: string | null;
}

/** El paso entre las páginas de una lista del panel. */
export function PanelPagination({
  label,
  status,
  previousLabel,
  nextLabel,
  previousHref,
  nextHref,
}: PanelPaginationProps): ReactElement {
  const linkStyles = getButtonLinkClassName("secondary", "light");
  return (
    <nav
      aria-label={label}
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
    >
      <p className="m-0 text-[14px] leading-[1.5] text-ink-subtle">{status}</p>
      <div className="flex flex-wrap gap-3">
        {previousHref ? (
          <Link to={previousHref} rel="prev" className={linkStyles}>
            {previousLabel}
          </Link>
        ) : null}
        {nextHref ? (
          <Link to={nextHref} rel="next" className={linkStyles}>
            {nextLabel}
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
