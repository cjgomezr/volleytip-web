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
import { readResendWebhook } from "./resend-webhook.server";

export interface ResendEventDependencies {
  /** `null` cuando el entorno no tiene destino de avisos configurado. */
  readonly secret: string | null;
  readonly events: DeliveryEvents;
}

const OK = 200;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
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
    await events.record(event);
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
  const reading = await readResendWebhook(request, secret);
  switch (reading.kind) {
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
