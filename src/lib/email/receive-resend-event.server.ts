/**
 * Atiende un aviso de Resend. Con cualquier respuesta que no sea 2xx, Resend
 * lo vuelve a intentar.
 */

import { serverEnv } from "../env.server";
import { createServiceSupabaseClient } from "../supabase/service-client.server";
import {
  createDeliveryEvents,
  type DeliveryEvent,
  type DeliveryEvents,
} from "./delivery-events.server";
import {
  readResendWebhook,
  type ResendWebhookReading,
} from "./resend-webhook.server";

export interface ResendEventDependencies {
  /** `null` cuando el entorno no tiene destino de avisos configurado. */
  readonly secret: string | null;
  readonly events: DeliveryEvents;
}

const OK = 200;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const CONTENT_TOO_LARGE = 413;
const SERVER_ERROR = 500;
const UNAVAILABLE = 503;

function respond(status: number): Response {
  return new Response(null, { status });
}

function openDependencies(): ResendEventDependencies {
  return {
    secret: serverEnv.resendWebhookSecret,
    events: createDeliveryEvents(createServiceSupabaseClient()),
  };
}

async function record(
  event: DeliveryEvent,
  events: DeliveryEvents,
): Promise<Response> {
  try {
    const outcome = await events.record(event);
    if (outcome === "unknown_email") {
      // Se responde bien y Resend no insiste: esta línea es lo único que
      // permite reenviarlo a mano desde su panel.
      console.warn(
        `Aviso de Resend ${event.eventId} (${event.type}) de un correo desconocido: ${event.providerId}`,
      );
    }
    return respond(OK);
  } catch (error) {
    console.error("No se pudo anotar un aviso de Resend", error);
    return respond(SERVER_ERROR);
  }
}

export async function receiveResendEvent(
  request: Request,
  { secret, events }: ResendEventDependencies = openDependencies(),
): Promise<Response> {
  if (secret === null) {
    console.error(
      "Llegó un aviso de Resend y falta RESEND_WEBHOOK_SECRET: no se puede verificar.",
    );
    return respond(UNAVAILABLE);
  }
  try {
    return await answer(await readResendWebhook(request, secret), events);
  } catch (error) {
    console.error("No se pudo leer un aviso de Resend", error);
    return respond(SERVER_ERROR);
  }
}

function answer(
  reading: ResendWebhookReading,
  events: DeliveryEvents,
): Response | Promise<Response> {
  switch (reading.kind) {
    case "too_large":
      return respond(CONTENT_TOO_LARGE);
    case "unsigned":
      return respond(UNAUTHORIZED);
    case "malformed":
      console.error("Un aviso de Resend firmado no tiene la forma esperada.");
      return respond(BAD_REQUEST);
    case "ignored":
      return respond(OK);
    case "delivery":
      return record(reading.event, events);
  }
}
