/** Las plantillas de respuesta de la base local, para las pruebas que
 * escriben. */
import type { LocalSupabaseStatus } from "../../src/testing/local-supabase-status";

/** La marca de las plantillas que crean las pruebas: las iniciales no se
 * tocan. */
export const TEST_TEMPLATE_MARK = "[pw]";

export async function removeTestReplyTemplates(
  status: LocalSupabaseStatus,
): Promise<void> {
  const query = new URLSearchParams({ name: `like.${TEST_TEMPLATE_MARK}*` });
  const response = await fetch(
    `${status.API_URL}/rest/v1/reply_templates?${query}`,
    {
      method: "DELETE",
      headers: {
        apikey: status.SECRET_KEY,
        Authorization: `Bearer ${status.SECRET_KEY}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(
      `No se pudieron borrar las plantillas (${response.status}): ${await response.text()}`,
    );
  }
}
