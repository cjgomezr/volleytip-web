import type { ReactElement } from "react";

import {
  MAX_TIKTOK_URL_LENGTH,
  MAX_TIP_SLUG_LENGTH,
  type TipEditorView,
} from "~/lib/admin/tip-editor";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import {
  TIP_FUNDAMENTAL_NAME_KEYS,
  TIP_FUNDAMENTALS,
  TIP_LEVEL_NAME_KEYS,
  TIP_LEVELS,
  TIP_PROMOS,
  type TipPromo,
} from "~/lib/tips";

import { SelectField } from "../../select-field";
import { TextField } from "../../text-field";
import { CARD_TITLE_STYLES } from "../messages/message-styles";
import { useFieldState, type TipRejection } from "./tip-field-values";

const PROMO_NAME_KEYS = {
  app: "panel.tips.editor.promo.app",
  social: "panel.tips.editor.promo.social",
} as const satisfies Record<TipPromo, MessageKey>;

type DetailFieldsProps = Pick<
  TipEditorView,
  | "state"
  | "fundamental"
  | "level"
  | "tiktokUrl"
  | "promo"
  | "slug"
  | "isSlugLocked"
  | "publishAt"
> & { readonly rejected: TipRejection | undefined };

function useOptions<Value extends string>(): (
  emptyKey: MessageKey,
  values: readonly Value[],
  labelKeys: Readonly<Record<Value, MessageKey>>,
) => { value: string; label: string }[] {
  const translate = useTranslate();
  return (emptyKey, values, labelKeys) => [
    { value: "", label: translate(emptyKey) },
    ...values.map((value) => {
      const labelKey: MessageKey = labelKeys[value];
      return { value, label: translate(labelKey) };
    }),
  ];
}

function Classification({
  fundamental,
  level,
  rejected,
}: Pick<
  DetailFieldsProps,
  "fundamental" | "level" | "rejected"
>): ReactElement {
  const translate = useTranslate();
  const fieldState = useFieldState(rejected);
  const buildOptions = useOptions<string>();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField
        zone="light"
        name="fundamental"
        label={translate("panel.tips.field.fundamental")}
        options={buildOptions(
          "panel.tips.unclassified",
          TIP_FUNDAMENTALS,
          TIP_FUNDAMENTAL_NAME_KEYS,
        )}
        {...fieldState("fundamental", { stored: fundamental ?? "" })}
      />
      <SelectField
        zone="light"
        name="level"
        label={translate("panel.tips.field.level")}
        options={buildOptions(
          "panel.tips.unclassified",
          TIP_LEVELS,
          TIP_LEVEL_NAME_KEYS,
        )}
        {...fieldState("level", { stored: level ?? "" })}
      />
    </div>
  );
}

function Publishing({
  state,
  slug,
  isSlugLocked,
  publishAt,
  rejected,
}: Pick<
  DetailFieldsProps,
  "state" | "slug" | "isSlugLocked" | "publishAt" | "rejected"
>): ReactElement {
  const translate = useTranslate();
  const fieldState = useFieldState(rejected);
  const isLive = state === "published" || state === "scheduled";
  const slugState = fieldState("slug", {
    stored: slug,
    maxLength: MAX_TIP_SLUG_LENGTH,
  });
  return (
    <>
      <TextField
        zone="light"
        name="slug"
        label={translate("panel.tips.editor.slug")}
        hint={translate(
          isSlugLocked
            ? "panel.tips.editor.slugLocked"
            : "panel.tips.editor.slugHint",
        )}
        isReadOnly={isSlugLocked}
        // Fija, muestra siempre la guardada.
        {...(isSlugLocked ? { ...slugState, defaultValue: slug } : slugState)}
        key={isSlugLocked ? "locked" : "editable"}
      />
      <TextField
        zone="light"
        type="datetime-local"
        name="publishAt"
        label={translate("panel.tips.editor.publishAt")}
        hint={translate(
          isLive
            ? "panel.tips.editor.publishAtLiveHint"
            : "panel.tips.editor.publishAtHint",
        )}
        {...fieldState("publishAt", { stored: publishAt })}
      />
    </>
  );
}

/** Lo que el tip tiene una sola vez, en cualquier idioma. */
export function TipDetailFields(props: DetailFieldsProps): ReactElement {
  const translate = useTranslate();
  const fieldState = useFieldState(props.rejected);
  const buildOptions = useOptions<TipPromo>();
  return (
    <div className="flex flex-col gap-4">
      <h2 className={CARD_TITLE_STYLES}>
        {translate("panel.tips.editor.details")}
      </h2>
      <Classification {...props} />
      <TextField
        zone="light"
        type="url"
        name="tiktokUrl"
        label={translate("panel.tips.editor.tiktok")}
        hint={translate("panel.tips.editor.tiktokHint")}
        {...fieldState("tiktokUrl", {
          stored: props.tiktokUrl,
          maxLength: MAX_TIKTOK_URL_LENGTH,
        })}
      />
      <SelectField
        zone="light"
        name="promo"
        label={translate("panel.tips.editor.promo")}
        options={buildOptions(
          "panel.tips.editor.promo.none",
          TIP_PROMOS,
          PROMO_NAME_KEYS,
        )}
        {...fieldState("promo", { stored: props.promo ?? "" })}
      />
      <Publishing {...props} />
    </div>
  );
}
