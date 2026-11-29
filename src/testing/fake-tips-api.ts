import { vi } from "vitest";

import {
  stubSupabase,
  type FakeSupabase,
  type FakeSupabaseOptions,
} from "./fake-supabase";

/** Una fila de las que devuelve `search_panel_tips`. */
export interface FakePanelTipRow {
  readonly id: string;
  readonly slug: string;
  readonly title_es: string | null;
  readonly has_english: boolean;
  readonly thumbnail_url: string | null;
  readonly fundamental: string | null;
  readonly level: string | null;
  readonly state: string;
  readonly published_at: string | null;
  readonly listed_at: string;
}

export interface FakeTipsOptions extends FakeSupabaseOptions {
  /** Las filas que cumplen la consulta, ya en el orden de la base. */
  readonly tips?: readonly FakePanelTipRow[];
  /** Cuántas dice la base que hay. Por defecto, las de `tips`. */
  readonly total?: number;
  /** Estado con que fallan las funciones de los tips. */
  readonly tipsFailureStatus?: number;
}

export interface FakeTipsCall {
  readonly name: string;
  /** El método: contar es `HEAD`. */
  readonly method: string;
  /** Los argumentos de la función, vengan en el cuerpo o en la dirección. */
  readonly args: Readonly<Record<string, unknown>>;
  /** La búsqueda de la dirección: orden y rango. */
  readonly query: URLSearchParams;
}

export interface FakeTipsApi extends FakeSupabase {
  readonly tipCalls: FakeTipsCall[];
}

export const FAKE_CREATED_TIP_ID = "44444444-4444-4444-8444-444444444444";

const RPC_PREFIX = "/rest/v1/rpc/";
const TIP_FUNCTIONS = ["search_panel_tips", "create_tip"];

async function readArgs(
  request: Request,
  url: URL,
): Promise<Record<string, unknown>> {
  if (request.method !== "POST") return Object.fromEntries(url.searchParams);
  return (await request.json()) as Record<string, unknown>;
}

/** Las funciones de los tips del panel, de mentira, encima de `stubSupabase`.
 * No filtra: lo que la base hace de verdad se prueba en
 * `src/db/panel-tips.integration.test.ts`. */
export function stubTipsApi({
  tips = [],
  total = tips.length,
  tipsFailureStatus,
  ...options
}: FakeTipsOptions = {}): FakeTipsApi {
  const supabase = stubSupabase(options);
  const fallback = globalThis.fetch;
  const tipCalls: FakeTipsCall[] = [];

  function answerSearch({ method, args }: FakeTipsCall): Response {
    if (method === "HEAD") {
      return new Response(null, {
        headers: { "Content-Range": `*/${total}` },
      });
    }
    const id = args.p_tip_id;
    return Response.json(
      id === undefined ? tips : tips.filter((tip) => tip.id === id),
    );
  }

  async function answer(request: Request, name: string): Promise<Response> {
    const url = new URL(request.url);
    const call = {
      name,
      method: request.method,
      args: await readArgs(request, url),
      query: url.searchParams,
    };
    tipCalls.push(call);
    if (tipsFailureStatus) {
      return Response.json({ message: "falló" }, { status: tipsFailureStatus });
    }
    if (name === "search_panel_tips") return answerSearch(call);
    return Response.json({
      id: FAKE_CREATED_TIP_ID,
      slug: call.args.p_slug,
    });
  }

  vi.stubGlobal(
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      const name = pathname.startsWith(RPC_PREFIX)
        ? pathname.slice(RPC_PREFIX.length)
        : "";
      return TIP_FUNCTIONS.includes(name)
        ? answer(request, name)
        : fallback(request);
    },
  );
  return Object.assign(supabase, { tipCalls });
}
