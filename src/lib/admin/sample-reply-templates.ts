import type {
  ReplyTemplateEditorView,
  ReplyTemplateListView,
  ReplyTemplateSaveOutcome,
} from "./reply-templates";

// Los datos de muestra de las plantillas de respuesta (/dev/plantillas), para
// capturar cada estado en Playwright sin sesión ni base. Son fijos.

export const SAMPLE_REPLY_TEMPLATE_STATES = [
  "lista",
  "vacia",
  "nueva",
  "editor",
  "errores",
] as const;

export type SampleReplyTemplateState =
  (typeof SAMPLE_REPLY_TEMPLATE_STATES)[number];

export type SampleReplyTemplates =
  | { readonly screen: "list"; readonly view: ReplyTemplateListView }
  | {
      readonly screen: "editor";
      readonly view: ReplyTemplateEditorView;
      readonly outcome?: ReplyTemplateSaveOutcome;
    };

const LANGUAGES = [
  { code: "es", name: "Español" },
  { code: "en", name: "English" },
] as const;

const LIST: ReplyTemplateListView = {
  createdId: null,
  groups: [
    {
      ...LANGUAGES[0],
      templates: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Información de camps",
          isActive: true,
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "Estado de un pedido",
          isActive: true,
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          name: "Propuesta de marca recibida para la temporada de torneos",
          isActive: false,
        },
      ],
    },
    {
      ...LANGUAGES[1],
      templates: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          name: "Camp information",
          isActive: true,
        },
        {
          id: "55555555-5555-4555-8555-555555555555",
          name: "Thanks for the tip suggestion",
          isActive: true,
        },
      ],
    },
  ],
};

const EMPTY_LIST: ReplyTemplateListView = {
  createdId: null,
  groups: LANGUAGES.map((language) => ({ ...language, templates: [] })),
};

const NEW_EDITOR: ReplyTemplateEditorView = {
  templateId: null,
  isActive: null,
  locale: "es",
  languages: LANGUAGES,
  fields: { name: "", subject: "", body: "" },
};

const EDITOR: ReplyTemplateEditorView = {
  templateId: "11111111-1111-4111-8111-111111111111",
  isActive: true,
  locale: "es",
  languages: LANGUAGES,
  fields: {
    name: "Información de camps",
    subject: "Información sobre los Volleyball Camps",
    body: "Hola {nombre},\n\nGracias por tu interés en los Volleyball Camps de VolleyTip. Cuéntanos en qué ciudad estás para enviarte las fechas.\n\nUn saludo,\nEquipo VolleyTip",
  },
};

// Un nombre demasiado largo y el asunto y el cuerpo vacíos.
const REJECTED: ReplyTemplateSaveOutcome = {
  status: "invalid",
  formError: null,
  values: {
    name: `Información de camps ${"para clubes y colegios ".repeat(4)}`,
    locale: "es",
    subject: "",
    body: "",
  },
  fieldErrors: { name: "tooLong", subject: "required", body: "required" },
};

export function buildSampleReplyTemplates(
  state: SampleReplyTemplateState,
): SampleReplyTemplates {
  switch (state) {
    case "lista":
      return { screen: "list", view: LIST };
    case "vacia":
      return { screen: "list", view: EMPTY_LIST };
    case "nueva":
      return { screen: "editor", view: NEW_EDITOR };
    case "editor":
      return { screen: "editor", view: EDITOR };
    case "errores":
      return { screen: "editor", view: NEW_EDITOR, outcome: REJECTED };
  }
}
