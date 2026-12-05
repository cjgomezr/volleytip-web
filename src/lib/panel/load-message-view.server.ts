import { randomUUID } from "node:crypto";

import { data, type LoaderFunctionArgs } from "react-router";

import { NOTICE_PARAM, type MessageView } from "../admin/messages";
import { getRequestLanguage } from "../i18n/languages";
import {
  readActiveTemplates,
  readReplies,
} from "./message-replies-reader.server";
import { readMessage } from "./messages-inbox.server";
import { buildMessageView } from "./messages-view.server";
import { panelSessionContext } from "./panel-middleware.server";

const NOT_FOUND_STATUS = 404;

/** Lo que pinta el detalle de un mensaje. Responde 404 si no existe. */
export async function loadMessageView({
  request,
  context,
  params,
}: LoaderFunctionArgs): Promise<MessageView> {
  const { client } = context.get(panelSessionContext);
  const message = await readMessage(client, params.messageId ?? "");
  if (message === null) throw data(null, { status: NOT_FOUND_STATUS });
  const [replies, templates] = await Promise.all([
    readReplies(client, message.id),
    readActiveTemplates(client, message.locale),
  ]);
  return buildMessageView(message, {
    language: getRequestLanguage(request),
    notice: new URL(request.url).searchParams.get(NOTICE_PARAM),
    replies,
    templates,
    submissionKey: randomUUID(),
  });
}
