/** El remitente de todos los correos del sitio (FR-068). */
export const EMAIL_SENDER = "VolleyTip <team@volleytip.com>";

/** Un correo ya armado, listo para salir. */
export interface OutgoingEmail {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  /** El proveedor no envía dos veces la misma llave. */
  readonly idempotencyKey: string;
}

export type DeliveryResult =
  | { readonly ok: true; readonly providerId: string }
  | { readonly ok: false; readonly error: string };

/** Por donde sale un correo. Un envío que falla devuelve el fallo. */
export interface EmailTransport {
  deliver(email: OutgoingEmail): Promise<DeliveryResult>;
}
