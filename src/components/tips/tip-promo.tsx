import type { ReactElement, ReactNode } from "react";

import { useTranslate } from "~/lib/i18n/translations-context";
import type { TipPromo as Promo } from "~/lib/tips";

import { Button } from "../button";
import { Eyebrow } from "../eyebrow";
import { SocialNetworkLinks } from "../social-network-links";

interface PromoBoxProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly text: string;
  readonly action: ReactNode;
}

function PromoBox({
  eyebrow,
  title,
  text,
  action,
}: PromoBoxProps): ReactElement {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-12 md:px-6 md:py-16">
      <section className="flex flex-col items-start gap-6 rounded-panel border-2 border-brand-red p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <div className="min-w-0">
          <Eyebrow text={eyebrow} />
          <h2 className="mt-2 mb-0 font-display text-[30px] leading-none font-normal uppercase md:text-[40px]">
            {title}
          </h2>
          <p className="mt-2.5 mb-0 text-[16px] leading-[1.5] text-ink-muted">
            {text}
          </p>
        </div>
        <div className="shrink-0">{action}</div>
      </section>
    </div>
  );
}

/** Lo que el tip tiene configurado para promocionar: la app o las redes. */
export function TipPromo({ promo }: { readonly promo: Promo }): ReactElement {
  const translate = useTranslate();
  if (promo === "app") {
    return (
      <PromoBox
        eyebrow={translate("tips.promo.app.eyebrow")}
        title={translate("tips.promo.app.title")}
        text={translate("tips.promo.app.text")}
        action={<Button to="app">{translate("tips.promo.app.action")}</Button>}
      />
    );
  }
  return (
    <PromoBox
      eyebrow={translate("tips.promo.social.eyebrow")}
      title={translate("tips.promo.social.title")}
      text={translate("tips.promo.social.text")}
      action={<SocialNetworkLinks />}
    />
  );
}
