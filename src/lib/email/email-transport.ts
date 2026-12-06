/** El remitente de todos los correos del sitio (FR-068). */
export const EMAIL_SENDER = "VolleyTip <team@volleytip.com>";

/** Un archivo que viaja con el correo. */
export interface EmailAttachment {
  readonly filename: string;
  readonly contentType: string;
  readonly content: Buffer;
}

/** Un correo ya armado, listo para salir. */
export interface OutgoingEmail {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly attachments?: EmailAttachment[];
  /** El proveedor no envía dos veces la misma llave. */
  readonly idempotencyKey: string;
}

export interface DeliveryFailure {
  readonly ok: false;
  /** `transient`: puede salir más tarde. `permanent`: la causa no va a
   * cambiar. `quota`: se acabó la cuota del proveedor. */
  readonly kind: "transient" | "permanent" | "quota";
  readonly error: string;
  /** La espera que pidió el proveedor. */
  readonly retryAfterSeconds?: number;
}

export type DeliveryResult =
  { readonly ok: true; readonly providerId: string } | DeliveryFailure;

/** Por donde sale un correo. Un envío que falla devuelve el fallo. */
export interface EmailTransport {
  deliver(email: OutgoingEmail): Promise<DeliveryResult>;
}
