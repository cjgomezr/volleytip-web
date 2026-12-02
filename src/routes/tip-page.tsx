import type { ReactElement } from "react";

import { TipActions } from "~/components/tips/tip-actions";
import { TipBreadcrumb } from "~/components/tips/tip-breadcrumb";
import { TipInfo } from "~/components/tips/tip-info";
import { TipMobileBar } from "~/components/tips/tip-mobile-bar";
import { TipNotes } from "~/components/tips/tip-notes";
import { TipPlayer } from "~/components/tips/tip-player";
import { TipPromo } from "~/components/tips/tip-promo";
import { TipRelated } from "~/components/tips/tip-related";
import { TipSiblingNav } from "~/components/tips/tip-sibling-nav";
import { useShareTip } from "~/components/tips/use-share-tip";
import { langFor } from "~/lib/i18n/lang-for";
import type { Language } from "~/lib/i18n/languages";
import type { TipDetail } from "~/lib/tip-detail.server";
import { buildPlayerUrl } from "~/lib/tip-player";
import type { TipOrientation } from "~/lib/tips";

interface LayoutStyles {
  readonly grid: string;
  readonly media: string;
  readonly info: string;
  readonly notes: string;
}

// En celular todo va en una columna: video, textos y notas. Con espacio, el
// video vertical queda en una columna angosta a la izquierda de los textos, y
// el horizontal ocupa la columna ancha con las notas debajo.
const LAYOUT_STYLES: Readonly<Record<TipOrientation, LayoutStyles>> = {
  vertical: {
    grid: "md:grid-cols-[300px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-10 lg:gap-x-14",
    media: "md:row-span-2",
    info: "md:col-start-2",
    notes: "md:col-start-2",
  },
  horizontal: {
    grid: "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10",
    media: "",
    info: "lg:col-start-2 lg:row-span-2 lg:row-start-1",
    notes: "lg:col-start-1",
  },
};

interface TipPageProps {
  readonly tip: TipDetail;
  readonly language: Language;
  readonly libraryId: string;
  /** La dirección canónica del tip, la que se comparte. */
  readonly shareUrl: string;
}

/** La página de un tip (FR-014). */
export function TipPage({
  tip,
  language,
  libraryId,
  shareUrl,
}: TipPageProps): ReactElement {
  const styles = LAYOUT_STYLES[tip.orientation];
  const sharing = useShareTip({ title: tip.text.title, url: shareUrl });
  return (
    <>
      <div className="mx-auto max-w-[1280px] px-4 pb-12 md:px-6 md:pb-[72px]">
        <TipBreadcrumb tip={tip} language={language} />
        <article className={`mt-4 grid items-start gap-8 ${styles.grid}`}>
          <div className={`min-w-0 ${styles.media}`}>
            <TipPlayer
              key={tip.id}
              title={tip.text.title}
              titleLang={langFor(tip.textLanguages.title, language)}
              orientation={tip.orientation}
              thumbnailUrl={tip.thumbnailUrl}
              playerUrl={buildPlayerUrl({
                libraryId,
                videoId: tip.bunnyVideoId,
              })}
            />
            <TipSiblingNav tip={tip} language={language} />
          </div>
          <div className={`min-w-0 ${styles.info}`}>
            <TipInfo
              tip={tip}
              language={language}
              actions={
                <TipActions
                  sharing={sharing}
                  tiktokUrl={tip.tiktokUrl}
                  shareUrl={shareUrl}
                />
              }
            />
          </div>
          <TipNotes tip={tip} language={language} className={styles.notes} />
        </article>
      </div>
      <TipRelated tip={tip} language={language} />
      <TipPromo promo={tip.promo} />
      <TipMobileBar tip={tip} language={language} sharing={sharing} />
    </>
  );
}
