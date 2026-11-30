import { data, type LoaderFunctionArgs } from "react-router";

import type {
  TipEditorLanguage,
  TipEditorView,
  TipTexts,
} from "../admin/tip-editor";
import type { PanelTipState } from "../admin/tips";
import { formatDate, toSiteDateTimeInput } from "../i18n/format";
import { getRequestLanguage, type Language } from "../i18n/languages";
import type { TypedSupabaseClient } from "../supabase/typed-client";
import { TIP_PROMOS, type TipPromo } from "../tips";
import { readActiveLanguages } from "./markets-view.server";
import { panelSessionContext } from "./panel-middleware.server";
import {
  isSlugLocked,
  readTipRecord,
  type TipRecord,
} from "./tip-record.server";
import { readTipVideo } from "./tip-video.server";

const NOT_FOUND_STATUS = 404;

function pickState({ status, published_at }: TipRecord): PanelTipState {
  const isFuture =
    published_at !== null && Date.parse(published_at) > Date.now();
  return status === "published" && isFuture ? "scheduled" : status;
}

function pickPromo({ promo }: TipRecord): TipPromo | null {
  const type =
    promo !== null && typeof promo === "object" && !Array.isArray(promo)
      ? promo.type
      : null;
  return TIP_PROMOS.find((known) => known === type) ?? null;
}

function toTexts(
  stored: TipRecord["tip_translations"][number] | undefined,
): TipTexts {
  const [key1 = "", key2 = "", key3 = ""] = stored?.keys ?? [];
  return {
    title: stored?.title ?? "",
    achievement: stored?.achievement ?? "",
    key1,
    key2,
    key3,
    commonError: stored?.common_error ?? "",
    practice: stored?.practice ?? "",
  };
}

function describeSchedule(
  tip: TipRecord,
  language: Language,
): TipEditorView["scheduledFor"] {
  if (pickState(tip) !== "scheduled" || tip.published_at === null) return null;
  return {
    dateTime: tip.published_at,
    text: formatDate(new Date(tip.published_at), language, { withTime: true }),
  };
}

function buildLanguages(
  languages: Awaited<ReturnType<typeof readActiveLanguages>>,
  tip: TipRecord,
): readonly TipEditorLanguage[] {
  return languages.map((language) => ({
    ...language,
    isTranslated: tip.tip_translations.some(
      ({ locale }) => locale === language.code,
    ),
  }));
}

async function buildTipEditorView(
  client: TypedSupabaseClient,
  tip: TipRecord,
  language: Language,
): Promise<TipEditorView> {
  const [languages, video] = await Promise.all([
    readActiveLanguages(client),
    readTipVideo(tip),
  ]);
  return {
    tipId: tip.id,
    state: pickState(tip),
    isFeatured: tip.is_featured,
    isSlugLocked: isSlugLocked(tip),
    slug: tip.slug,
    fundamental: tip.fundamental,
    level: tip.level,
    tiktokUrl: tip.tiktok_url ?? "",
    promo: pickPromo(tip),
    publishAt:
      tip.published_at === null
        ? ""
        : toSiteDateTimeInput(new Date(tip.published_at)),
    scheduledFor: describeSchedule(tip, language),
    languages: buildLanguages(languages, tip),
    texts: Object.fromEntries(
      languages.map(({ code }) => [
        code,
        toTexts(tip.tip_translations.find(({ locale }) => locale === code)),
      ]),
    ),
    video,
  };
}

/** El `loader` de las rutas del editor. Responde 404 si el tip no existe. */
export async function loadTipEditor({
  request,
  context,
  params,
}: LoaderFunctionArgs): Promise<TipEditorView> {
  const { client } = context.get(panelSessionContext);
  const tip = await readTipRecord(client, params.tipId ?? "");
  if (tip === null) throw data(null, { status: NOT_FOUND_STATUS });
  return buildTipEditorView(client, tip, getRequestLanguage(request));
}
