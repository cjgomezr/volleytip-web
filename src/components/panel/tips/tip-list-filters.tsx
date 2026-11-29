import { useEffect, useRef, type ReactElement, type RefObject } from "react";
import { Form, Link } from "react-router";

import {
  PANEL_TIP_STATES,
  TIP_PARAMS,
  TIP_STATE_LABEL_KEYS,
  type TipListQuery,
} from "~/lib/admin/tips";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useOfflineGuard } from "~/lib/panel/use-offline-guard";
import { TIP_FUNDAMENTAL_NAME_KEYS, TIP_FUNDAMENTALS } from "~/lib/tips";

import { Button } from "../../button";
import { SelectField } from "../../select-field";
import { TextField } from "../../text-field";
import { TEXT_LINK_STYLES } from "../messages/message-styles";
import { UnsentNotice } from "../unsent-notice";

// Los campos no son controlados. Cuando la dirección cambia sin que la
// persona los toque ("Quitar los filtros", atrás), se ponen al día sin volver
// a montarlos: así el foco no se pierde al filtrar.
function useFieldsFromAddress({
  search,
  state,
  fundamental,
}: TipListQuery): RefObject<HTMLDivElement | null> {
  const fields = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const values = {
      [TIP_PARAMS.search]: search,
      [TIP_PARAMS.state]: state ?? "",
      [TIP_PARAMS.fundamental]: fundamental ?? "",
    };
    for (const [name, value] of Object.entries(values)) {
      const field = fields.current?.querySelector<
        HTMLInputElement | HTMLSelectElement
      >(`[name="${name}"]`);
      if (field) field.value = value;
    }
  }, [search, state, fundamental]);
  return fields;
}

interface TipListFiltersProps {
  readonly query: TipListQuery;
  /** La dirección de la lista sin filtros. */
  readonly listPath: string;
  /** Si ofrece quitar los filtros aquí. */
  readonly canClear: boolean;
}

/** Los filtros de la lista. Es un formulario GET: quedan en la dirección y
 * funcionan sin JavaScript. */
export function TipListFilters({
  query,
  listPath,
  canClear,
}: TipListFiltersProps): ReactElement {
  const offline = useOfflineGuard();
  const translate = useTranslate();
  const fields = useFieldsFromAddress(query);

  function buildOptions<Value extends string>(
    allKey: MessageKey,
    values: readonly Value[],
    labelKeys: Readonly<Record<Value, MessageKey>>,
  ): { value: string; label: string }[] {
    return [
      { value: "", label: translate(allKey) },
      ...values.map((value) => {
        const labelKey: MessageKey = labelKeys[value];
        return { value, label: translate(labelKey) };
      }),
    ];
  }

  return (
    <Form
      onSubmit={offline.onSubmit}
      method="get"
      action={listPath}
      role="search"
      aria-label={translate("panel.tips.filters.label")}
      className="mt-5 rounded-card bg-surface-light p-4 md:p-5"
    >
      {offline.isBlocked ? (
        <div className="mb-4">
          <UnsentNotice />
        </div>
      ) : null}
      <div
        ref={fields}
        className="grid gap-4 lg:grid-cols-[1.5fr_1.3fr_1.6fr_auto] lg:items-end"
      >
        <TextField
          zone="light"
          type="search"
          name={TIP_PARAMS.search}
          label={translate("panel.tips.filters.search")}
          defaultValue={query.search}
        />
        <SelectField
          zone="light"
          name={TIP_PARAMS.state}
          label={translate("panel.tips.filters.state")}
          options={buildOptions(
            "panel.tips.filters.allStates",
            PANEL_TIP_STATES,
            TIP_STATE_LABEL_KEYS,
          )}
          defaultValue={query.state ?? ""}
        />
        <SelectField
          zone="light"
          name={TIP_PARAMS.fundamental}
          label={translate("panel.tips.field.fundamental")}
          options={buildOptions(
            "panel.tips.filters.allFundamentals",
            TIP_FUNDAMENTALS,
            TIP_FUNDAMENTAL_NAME_KEYS,
          )}
          defaultValue={query.fundamental ?? ""}
        />
        {/* Desde 1024 px va en la misma fila, a la altura de los campos. */}
        <div className="flex flex-col items-start lg:pb-px">
          <Button type="submit" variant="secondary" zone="light">
            {translate("panel.tips.filters.submit")}
          </Button>
        </div>
      </div>
      {canClear ? (
        <Link to={listPath} className={`mt-2 ${TEXT_LINK_STYLES}`}>
          {translate("panel.tips.filters.clear")}
        </Link>
      ) : null}
    </Form>
  );
}
