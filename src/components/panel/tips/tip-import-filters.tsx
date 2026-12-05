import type { ReactElement } from "react";
import { Form, Link } from "react-router";

import {
  TIP_ORIENTATION_NAME_KEYS,
  TIP_VIDEO_STATUS_KEYS,
} from "~/lib/admin/tip-editor";
import {
  TIP_IMPORT_ORDER_KEYS,
  TIP_IMPORT_ORDERS,
  TIP_IMPORT_ORIENTATIONS,
  TIP_IMPORT_PARAMS,
  TIP_IMPORT_STATUSES,
  type TipImportQuery,
} from "~/lib/admin/tip-import";
import type { MessageKey } from "~/lib/i18n/translate";
import { useTranslate } from "~/lib/i18n/translations-context";
import { useOfflineGuard } from "~/lib/panel/use-offline-guard";

import { Button } from "../../button";
import { SelectField } from "../../select-field";
import { TextField } from "../../text-field";
import { TEXT_LINK_STYLES } from "../messages/message-styles";
import { UnsentNotice } from "../unsent-notice";
import { useFieldsFromAddress } from "../use-fields-from-address";

interface TipImportFiltersProps {
  readonly query: TipImportQuery;
  /** La dirección de la pantalla sin filtros. */
  readonly importPath: string;
  /** A dónde lleva "Quitar los filtros". Nulo: no se ofrece aquí. */
  readonly clearPath: string | null;
}

/** El buscador, los filtros y el orden. Es un formulario GET: quedan en la
 * dirección, funcionan sin JavaScript y, al no mandar la página, vuelven a la
 * primera. */
export function TipImportFilters({
  query,
  importPath,
  clearPath,
}: TipImportFiltersProps): ReactElement {
  const offline = useOfflineGuard();
  const translate = useTranslate();
  const fields = useFieldsFromAddress<HTMLDivElement>({
    [TIP_IMPORT_PARAMS.search]: query.search,
    [TIP_IMPORT_PARAMS.orientation]: query.orientation ?? "",
    [TIP_IMPORT_PARAMS.status]: query.status ?? "",
    [TIP_IMPORT_PARAMS.order]: query.order,
  });

  function buildOptions<Value extends string>(
    values: readonly Value[],
    labelKeys: Readonly<Record<Value, MessageKey>>,
  ): { value: string; label: string }[] {
    return values.map((value) => {
      const labelKey: MessageKey = labelKeys[value];
      return { value, label: translate(labelKey) };
    });
  }

  const allOrientations = {
    value: "",
    label: translate("panel.tips.import.filters.allOrientations"),
  };
  const allStates = {
    value: "",
    label: translate("panel.tips.filters.allStates"),
  };

  return (
    <Form
      onSubmit={offline.onSubmit}
      method="get"
      action={importPath}
      role="search"
      aria-label={translate("panel.tips.import.filters.label")}
      className="mt-4 rounded-card bg-surface-light p-4 md:p-5"
    >
      {offline.isBlocked ? (
        <div className="mb-4">
          <UnsentNotice />
        </div>
      ) : null}
      <div
        ref={fields}
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.6fr_0.9fr_1.25fr_1.1fr_auto] xl:items-end"
      >
        <TextField
          zone="light"
          type="search"
          name={TIP_IMPORT_PARAMS.search}
          label={translate("panel.tips.filters.search")}
          defaultValue={query.search}
        />
        <SelectField
          zone="light"
          name={TIP_IMPORT_PARAMS.orientation}
          label={translate("panel.tips.editor.video.orientation")}
          options={[
            allOrientations,
            ...buildOptions(TIP_IMPORT_ORIENTATIONS, TIP_ORIENTATION_NAME_KEYS),
          ]}
          defaultValue={query.orientation ?? ""}
        />
        <SelectField
          zone="light"
          name={TIP_IMPORT_PARAMS.status}
          label={translate("panel.tips.filters.state")}
          options={[
            allStates,
            ...buildOptions(TIP_IMPORT_STATUSES, TIP_VIDEO_STATUS_KEYS),
          ]}
          defaultValue={query.status ?? ""}
        />
        <SelectField
          zone="light"
          name={TIP_IMPORT_PARAMS.order}
          label={translate("panel.tips.import.order.label")}
          options={buildOptions(TIP_IMPORT_ORDERS, TIP_IMPORT_ORDER_KEYS)}
          defaultValue={query.order}
        />
        {/* Desde 1280 px va en la misma fila, a la altura de los campos. */}
        <div className="flex flex-col items-start xl:pb-px">
          <Button type="submit" variant="secondary" zone="light">
            {translate("panel.tips.filters.submit")}
          </Button>
        </div>
      </div>
      {clearPath !== null ? (
        <Link to={clearPath} className={`mt-2 ${TEXT_LINK_STYLES}`}>
          {translate("panel.tips.filters.clear")}
        </Link>
      ) : null}
    </Form>
  );
}
