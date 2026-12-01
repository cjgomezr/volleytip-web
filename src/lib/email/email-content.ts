/** Lo que una plantilla pone dentro del correo. Es texto, nunca HTML. */

export const EMAIL_BAND_VARIANTS = ["lime", "red", "night", "light"] as const;

/** El color de la franja del título. */
export type EmailBandVariant = (typeof EMAIL_BAND_VARIANTS)[number];

export interface EmailButton {
  readonly label: string;
  /** Absoluta: un correo no tiene una página contra la cual resolverla. */
  readonly url: string;
}

export interface EmailContent {
  readonly band: EmailBandVariant;
  readonly title: string;
  readonly paragraphs: readonly string[];
  /** Un correo lleva como máximo un botón. */
  readonly button?: EmailButton;
}
