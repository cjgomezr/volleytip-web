import type { Translate } from "../i18n/translate";
import { INSTAGRAM_URL, TIKTOK_URL, WHATSAPP_NUMBER } from "../social-links";

export interface EmailFooterLink {
  readonly label: string;
  readonly url: string;
}

/** El pie de todos los correos, en el idioma del correo. */
export interface EmailFooter {
  /** Cómo pedir ayuda. Lleva el número de WhatsApp escrito. */
  readonly help: string;
  readonly signature: string;
  readonly networks: readonly EmailFooterLink[];
}

export function buildEmailFooter(translate: Translate): EmailFooter {
  return {
    help: translate("email.footer.help", { phone: WHATSAPP_NUMBER }),
    signature: translate("email.footer.signature"),
    networks: [
      { label: translate("footer.social.instagram"), url: INSTAGRAM_URL },
      { label: translate("footer.social.tiktok"), url: TIKTOK_URL },
    ],
  };
}
