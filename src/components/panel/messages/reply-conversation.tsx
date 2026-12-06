import type { ReactElement } from "react";

import {
  REPLY_DELIVERY_LABEL_KEYS,
  type ReplyDelivery,
  type ReplyView,
} from "~/lib/admin/message-replies";
import { useTranslate } from "~/lib/i18n/translations-context";

import { FieldErrorIcon } from "../../field-error-icon";
import { BADGE_STYLES } from "./message-badges";
import {
  CARD_STYLES,
  CARD_TITLE_STYLES,
  TEXT_LINK_STYLES,
} from "./message-styles";

// El color acompaña al texto, que es el que dice el estado.
const DELIVERY_STYLES: Record<ReplyDelivery, string> = {
  sent: "bg-brand-mist text-brand-night",
  delivered: "bg-brand-lime text-brand-night",
  bounced: "bg-brand-red text-brand-night",
  unsent: "bg-brand-red text-brand-night",
  pending: "bg-brand-mist text-brand-night",
};

// Enlaces de verdad y no `<Link>`: la descarga sale del sitio.
function Attachments({
  attachments,
}: {
  readonly attachments: ReplyView["attachments"];
}): ReactElement | null {
  const translate = useTranslate();
  if (attachments.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="m-0 text-[13px] leading-[1.4] text-ink-subtle">
        {translate("panel.messages.reply.attachments.list")}
      </p>
      <ul data-reply-attachments className="m-0 flex list-none flex-col p-0">
        {attachments.map(({ id, name, size, href }) => (
          <li key={id}>
            <a href={href} className={`${TEXT_LINK_STYLES} gap-2`}>
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              <span className="shrink-0 font-normal">{size}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Reply(reply: ReplyView): ReactElement {
  const translate = useTranslate();
  const { delivery, error, willRetry } = reply;
  return (
    <li data-reply={delivery} className={CARD_STYLES}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 min-w-0 text-[14px] leading-[1.5] text-ink-subtle [overflow-wrap:anywhere]">
          <strong className="text-brand-night">
            {reply.author ?? translate("panel.messages.reply.noAuthor")}
          </strong>
          {" · "}
          <time dateTime={reply.dateTime}>{reply.date}</time>
        </p>
        <span className={`${BADGE_STYLES} ${DELIVERY_STYLES[delivery]}`}>
          {translate(REPLY_DELIVERY_LABEL_KEYS[delivery])}
        </span>
      </div>
      <h3 className="mt-3 mb-0 text-[16px] leading-[1.4] font-bold [overflow-wrap:anywhere]">
        {reply.subject}
      </h3>
      {/* Texto de una persona: va como texto, con sus saltos de línea. */}
      <p
        data-reply-body
        className="mt-2 mb-0 text-[16px] leading-[1.7] whitespace-pre-wrap [overflow-wrap:anywhere]"
      >
        {reply.body}
      </p>
      <Attachments attachments={reply.attachments} />
      {error === null && !willRetry ? null : (
        <p
          data-reply-error
          className="mt-3 mb-0 flex items-start gap-2 text-[14px] leading-[1.5] font-bold text-brand-red-deep"
        >
          <FieldErrorIcon />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {error}
            {willRetry ? (
              <span className="block">
                {translate("panel.messages.reply.willRetry")}
              </span>
            ) : null}
          </span>
        </p>
      )}
    </li>
  );
}

/** Las respuestas del equipo, debajo del mensaje original. */
export function ReplyConversation({
  replies,
}: {
  readonly replies: readonly ReplyView[];
}): ReactElement | null {
  const translate = useTranslate();
  if (replies.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className={CARD_TITLE_STYLES}>
        {translate("panel.messages.reply.conversation")}
      </h2>
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {replies.map((reply) => (
          <Reply key={reply.id} {...reply} />
        ))}
      </ol>
    </section>
  );
}
