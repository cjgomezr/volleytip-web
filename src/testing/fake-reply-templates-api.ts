import { vi } from "vitest";

import {
  BOTH_LANGUAGES,
  type FakeLanguageRow,
  type FakeRpcCall,
  type FakeRpcFailure,
} from "./fake-faqs-api";
import {
  stubSupabase,
  type FakeSupabase,
  type FakeSupabaseOptions,
} from "./fake-supabase";

export interface FakeReplyTemplateRow {
  readonly id: string;
  readonly name: string;
  readonly locale: string;
  readonly subject: string;
  readonly body: string;
  readonly is_active: boolean;
}

export interface FakeReplyTemplatesOptions extends FakeSupabaseOptions {
  /** Las plantillas, ya en el orden en que la base las devolvería. */
  readonly templates?: readonly FakeReplyTemplateRow[];
  /** Las filas de `languages`. Por defecto los dos idiomas, activos. */
  readonly languages?: readonly FakeLanguageRow[];
  /** Lo que contesta cada función de la base, por su nombre. */
  readonly rpcResults?: Readonly<Record<string, unknown>>;
  /** Hace fallar toda llamada a una función de la base. */
  readonly rpcFailure?: FakeRpcFailure;
}

export interface FakeReplyTemplatesApi extends FakeSupabase {
  readonly rpcCalls: FakeRpcCall[];
  /** La dirección de cada lectura de `reply_templates`. */
  readonly templateReads: string[];
}

const RPC_PREFIX = "/rest/v1/rpc/";

/** La tabla de las plantillas de respuesta y sus funciones, de mentira, encima
 * de `stubSupabase`. Lo que la base hace de verdad se prueba en
 * `src/db/reply-templates.integration.test.ts`. */
export function stubReplyTemplatesApi({
  templates = [],
  languages = BOTH_LANGUAGES,
  rpcResults = {},
  rpcFailure,
  ...options
}: FakeReplyTemplatesOptions = {}): FakeReplyTemplatesApi {
  const supabase = stubSupabase(options);
  const fallback = globalThis.fetch;
  const rpcCalls: FakeRpcCall[] = [];
  const templateReads: string[] = [];

  async function answerRpc(request: Request, name: string): Promise<Response> {
    rpcCalls.push({
      name,
      body: await request.json(),
      authorization: request.headers.get("authorization"),
    });
    if (rpcFailure) {
      const { status, ...error } = rpcFailure;
      return Response.json(error, { status });
    }
    return Response.json(rpcResults[name] ?? null);
  }

  function answerTemplates(url: URL): Response {
    templateReads.push(url.search);
    const id = url.searchParams.get("id")?.replace("eq.", "");
    return Response.json(
      id === undefined
        ? templates
        : templates.filter((template) => template.id === id),
    );
  }

  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname.startsWith(RPC_PREFIX)) {
        return answerRpc(request, url.pathname.slice(RPC_PREFIX.length));
      }
      if (url.pathname === "/rest/v1/reply_templates") {
        return answerTemplates(url);
      }
      if (url.pathname === "/rest/v1/languages") {
        return Response.json(languages);
      }
      return fallback(request);
    },
  );
  return Object.assign(supabase, { rpcCalls, templateReads });
}
