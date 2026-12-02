import type { EmailBandVariant } from "./email-content";

/** Cómo se nombra cada franja en la dirección de `/dev/correos`
 * (`?franja=`). Lo leen el servidor y los enlaces de la página. */
export const BAND_PARAMS: Readonly<Record<EmailBandVariant, string>> = {
  lime: "lima",
  red: "rojo",
  night: "noche",
  light: "clara",
};
