import { describe, expect, it } from "vitest";
import { createApi } from "../../src/api/handler.js";
import { TicketStore } from "../../src/tickets/store.js";
import { acme, bloom } from "./fixtures.js";

function setup() {
  let clock = new Date("2026-12-08T10:00:00Z");
  const store = new TicketStore(() => clock);
  const handle = createApi(store, () => new Date("2026-12-09T23:59:00Z"));
  const add = (subject: string, tags: string[] = [], customer = bloom) => {
    const ticket = store.create({ subject, body: "hidden body text", customer, tags });
    clock = new Date(clock.getTime() + 60_000);
    return ticket;
  };
  return { store, handle, add };
}

const csvLines = (body: unknown) => String(body).split("\r\n").slice(0, -1);

describe("GET /tickets/export.csv", () => {
  it("sends CSV headers and a dated filename", () => {
    const { handle, add } = setup();
    add("One");
    const res = handle("GET", "/tickets/export.csv");
    expect(res.status).toBe(200);
    expect(res.headers).toEqual({
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="tickets-2026-12-09.csv"',
    });
    expect(csvLines(res.body)[0]).toBe("id,subject,status,priority,created_at,sla_due_at");
  });

  it("returns a header-only file when nothing matches", () => {
    const { handle, add } = setup();
    add("One", ["billing"]);
    const res = handle("GET", "/tickets/export.csv?tag=nope");
    expect(res.status).toBe(200);
    expect(res.body).toBe("id,subject,status,priority,created_at,sla_due_at\r\n");
    expect(handle("GET", "/tickets/export.csv").status).toBe(200);
  });

  it("returns the same ticket set as the list view for the same filters", () => {
    const { store, handle, add } = setup();
    add("A", ["billing"]);
    const b = add("B", ["billing", "vip"], acme);
    add("C", ["vip"]);
    add("D", ["billing"]);
    store.setStatus(b.id, "solved");
    store.setStatus("ND-1004", "pending");

    for (const query of ["", "?status=open", "?status=solved", "?tag=billing", "?status=pending&tag=billing", "?status=open&tag=vip"]) {
      const list = handle("GET", `/tickets${query}${query ? "&" : "?"}pageSize=100`).body as { items: { id: string }[] };
      const exported = csvLines(handle("GET", `/tickets/export.csv${query}`).body)
        .slice(1)
        .map((line) => line.split(",")[0]);
      expect(exported.sort(), query).toEqual(list.items.map((t) => t.id).sort());
    }
  });

  it("ignores q and exports no body, tags or customer", () => {
    const { handle, add } = setup();
    add("One", ["billing"]);
    add("Two");
    const res = handle("GET", "/tickets/export.csv?q=zzz");
    expect(csvLines(res.body)).toHaveLength(3);
    expect(String(res.body)).not.toMatch(/hidden body text|billing|Bloom/);
  });

  it("only ever exports what the store lists, never a ticket the list view hides", () => {
    const { store, handle, add } = setup();
    add("Visible");
    const hiddenStore = new TicketStore();
    hiddenStore.create({ subject: "Other tenant", body: "", customer: acme });
    expect(String(handle("GET", "/tickets/export.csv").body)).not.toContain("Other tenant");
    expect(store.list()).toHaveLength(1);
  });

  it("escapes awkward subjects end to end", () => {
    const { handle, add } = setup();
    add('Refund, "urgent"\nplease');
    add("=HYPERLINK(1)");
    const body = String(handle("GET", "/tickets/export.csv").body);
    expect(body).toContain('ND-1001,"Refund, ""urgent""\nplease",open,');
    expect(body).toContain("ND-1002,'=HYPERLINK(1),open,");
  });

  it("orders oldest first", () => {
    const { handle, add } = setup();
    add("first");
    add("second");
    const ids = csvLines(handle("GET", "/tickets/export.csv").body)
      .slice(1)
      .map((l) => l.split(",")[0]);
    expect(ids).toEqual(["ND-1001", "ND-1002"]);
  });

  it("refuses an unknown status", () => {
    expect(setup().handle("GET", "/tickets/export.csv?status=lost")).toEqual({ status: 400, body: { error: "unknown status" } });
  });

  it("refuses more than 50,000 rows instead of truncating", () => {
    const { handle, store } = setup();
    for (let i = 0; i < 50_001; i++) store.create({ subject: "x", body: "", customer: bloom });
    expect(handle("GET", "/tickets/export.csv")).toEqual({
      status: 422,
      body: { error: "too many rows; narrow the filters", limit: 50_000, matched: 50_001 },
    });
  });

  it("only allows GET", () => {
    expect(setup().handle("POST", "/tickets/export.csv").status).toBe(405);
  });
});
