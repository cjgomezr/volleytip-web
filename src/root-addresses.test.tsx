import type { ComponentProps, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import App from "./root";

const ORIGIN = "https://sitio.volleytip.test";

function Root(): ReactElement {
  const props = {
    loaderData: { siteOrigin: ORIGIN },
  } as unknown as ComponentProps<typeof App>;
  return <App {...props} />;
}

/** La raíz sobre una página, con o sin los datos de su loader: sin ellos es
 * como queda cuando el loader lanza. */
function renderAt(path: string, pageData?: object): string {
  const Stub = createRoutesStub([
    {
      id: "root",
      path: "/",
      Component: Root,
      children: [{ id: "page", path: "*", Component: () => null }],
    },
  ]);
  const loaderData = pageData === undefined ? {} : { page: pageData };
  return renderToStaticMarkup(
    <Stub initialEntries={[path]} hydrationData={{ loaderData }} />,
  );
}

describe("direcciones para buscadores de una página con un dato en la dirección", () => {
  it("con su registro declara la canónica y los idiomas", () => {
    const html = renderAt("/tips/saque-flotado", { title: "Saque" });

    expect(html).toContain(
      `<link rel="canonical" href="${ORIGIN}/tips/saque-flotado"/>`,
    );
    expect(html).toContain('hrefLang="en"');
  });

  it.each(["/tips/no-existe", "/en/tips/no-existe", "/r/a.b"])(
    "sin su registro (el 404 de %s) no declara ninguna",
    (path) => {
      expect(renderAt(path)).not.toContain("<link");
    },
  );

  it("una página sin datos en la dirección las declara siempre", () => {
    expect(renderAt("/en/")).toContain('rel="canonical"');
  });
});
