import { describe, expect, it, vi } from "vitest";
import { createApi } from "../../src/api/handler.js";
import { TicketStore } from "../../src/tickets/store.js";
import { renderTicketListPage } from "../../src/ui/ticket-list.js";

class FakeElement {
  hidden = false;
  disabled = false;
  value = "";
  className = "";
  textContent = "";
  href = "";
  download = "";
  listeners: Record<string, (event: { preventDefault(): void }) => void> = {};
  addEventListener(type: string, fn: (event: { preventDefault(): void }) => void) {
    this.listeners[type] = fn;
  }
  replaceChildren() {}
  append() {}
  remove() {}
  click() {}
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function boot(fetchImpl: (url: string) => Promise<Response>) {
  const ids = ["filters", "status", "tag", "rows", "summary", "list-error", "export", "export-status"];
  const els = Object.fromEntries(ids.map((id) => [id, new FakeElement()])) as Record<string, FakeElement>;
  const links: FakeElement[] = [];
  const fetchMock = vi.fn(fetchImpl);
  const document = {
    getElementById: (id: string) => els[id],
    createElement: () => {
      const el = new FakeElement();
      links.push(el);
      return el;
    },
    body: new FakeElement(),
  };
  const script = /<script>([\s\S]*)<\/script>/.exec(renderTicketListPage())?.[1] ?? "";
  new Function("document", "fetch", "URL", script)(document, fetchMock, {
    createObjectURL: () => "blob:test",
    revokeObjectURL: () => {},
  });
  const submitFilters = (status: string, tag: string) => {
    els["status"]!.value = status;
    els["tag"]!.value = tag;
    els["filters"]!.listeners["submit"]!({ preventDefault() {} });
  };
  const exportButton = els["export"]!;
  return { els, fetchMock, links, submitFilters, clickExport: () => exportButton.listeners["click"]!({ preventDefault() {} }) };
}

const listBody = { items: [], page: 1, pageSize: 20, total: 0, totalPages: 1 };
const csvResponse = () =>
  new Response("id\r\n", { headers: { "content-disposition": 'attachment; filename="tickets-2026-12-09.csv"' } });

describe("GET / (ticket list page)", () => {
  it("serves HTML with an Export CSV button", () => {
    const handle = createApi(new TicketStore());
    const res = handle("GET", "/");
    expect(res.status).toBe(200);
    expect(res.headers).toEqual({ "content-type": "text/html; charset=utf-8" });
    expect(String(res.body)).toMatch(/<button id="export"[^>]*>Export CSV<\/button>/);
  });
});

describe("ticket list page script", () => {
  it("exports with no filters applied", async () => {
    const { fetchMock, clickExport, els, links } = boot(async (url) =>
      url.startsWith("/tickets/export.csv") ? csvResponse() : jsonResponse(200, listBody),
    );
    await flush();
    clickExport();
    await flush();
    expect(fetchMock).toHaveBeenCalledWith("/tickets/export.csv?");
    expect(links[0]?.download).toBe("tickets-2026-12-09.csv");
    expect(els["export-status"]?.textContent).toBe("Export downloaded.");
    expect(els["export"]?.disabled).toBe(false);
  });

  it("exports the applied status and tag filters, not unapplied input", async () => {
    const { fetchMock, clickExport, submitFilters, els } = boot(async (url) =>
      url.startsWith("/tickets/export.csv") ? csvResponse() : jsonResponse(200, listBody),
    );
    await flush();
    submitFilters("open", " billing ");
    await flush();
    els["status"]!.value = "solved";
    clickExport();
    await flush();
    expect(fetchMock).toHaveBeenCalledWith("/tickets?status=open&tag=billing");
    expect(fetchMock).toHaveBeenCalledWith("/tickets/export.csv?status=open&tag=billing");
  });

  it("shows a loading state and disables the button while exporting", async () => {
    let finish: (res: Response) => void = () => {};
    const { clickExport, els } = boot((url) =>
      url.startsWith("/tickets/export.csv")
        ? new Promise<Response>((resolve) => (finish = resolve))
        : Promise.resolve(jsonResponse(200, listBody)),
    );
    await flush();
    clickExport();
    expect(els["export-status"]?.textContent).toBe("Exporting…");
    expect(els["export"]?.disabled).toBe(true);
    finish(csvResponse());
    await flush();
    expect(els["export"]?.disabled).toBe(false);
  });

  it("shows the server error when the export fails", async () => {
    const { clickExport, els } = boot(async (url) =>
      url.startsWith("/tickets/export.csv")
        ? jsonResponse(422, { error: "too many rows; narrow the filters" })
        : jsonResponse(200, listBody),
    );
    await flush();
    clickExport();
    await flush();
    expect(els["export-status"]?.className).toBe("error");
    expect(els["export-status"]?.textContent).toBe("Export failed: too many rows; narrow the filters");
    expect(els["export"]?.disabled).toBe(false);
  });

  it("shows an error when the network fails", async () => {
    const { clickExport, els } = boot(async (url) => {
      if (url.startsWith("/tickets/export.csv")) throw new TypeError("offline");
      return jsonResponse(200, listBody);
    });
    await flush();
    clickExport();
    await flush();
    expect(els["export-status"]?.textContent).toBe("Export failed: offline");
  });

  it("shows loading and error states for the list", async () => {
    const { els } = boot(async () => jsonResponse(500, { error: "boom" }));
    expect(els["summary"]?.textContent).toBe("Loading tickets…");
    await flush();
    expect(els["list-error"]?.hidden).toBe(false);
    expect(els["list-error"]?.textContent).toBe("Could not load tickets: boom");
  });
});
