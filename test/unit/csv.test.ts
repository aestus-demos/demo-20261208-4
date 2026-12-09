import { describe, expect, it } from "vitest";
import { sortForExport, ticketsToCsv } from "../../src/tickets/csv.js";
import type { Ticket } from "../../src/tickets/types.js";
import { bloom } from "./fixtures.js";

function ticket(overrides: Partial<Ticket>): Ticket {
  return {
    id: "ND-1001",
    subject: "Subject",
    body: "secret body",
    customer: bloom,
    status: "open",
    priority: "P3",
    tags: ["billing"],
    createdAt: "2026-11-27T09:30:00.000Z",
    dueAt: "2026-11-28T09:30:00.000Z",
    ...overrides,
  };
}

describe("ticketsToCsv", () => {
  it("returns only the header row for no tickets", () => {
    expect(ticketsToCsv([])).toBe("id,subject,status,priority,created_at,sla_due_at\r\n");
  });

  it("writes the contract columns and no others, ending every row with CRLF", () => {
    expect(ticketsToCsv([ticket({})])).toBe(
      "id,subject,status,priority,created_at,sla_due_at\r\n" +
        "ND-1001,Subject,open,P3,2026-11-27T09:30:00.000Z,2026-11-28T09:30:00.000Z\r\n",
    );
  });

  it("quotes commas, quotes and newlines in subjects", () => {
    const csv = ticketsToCsv([
      ticket({ id: "ND-1", subject: "a, b" }),
      ticket({ id: "ND-2", subject: 'say "hi"' }),
      ticket({ id: "ND-3", subject: "line1\nline2" }),
      ticket({ id: "ND-4", subject: "line1\r\nline2" }),
    ]);
    expect(csv).toContain('ND-1,"a, b",');
    expect(csv).toContain('ND-2,"say ""hi""",');
    expect(csv).toContain('ND-3,"line1\nline2",');
    expect(csv).toContain('ND-4,"line1\r\nline2",');
  });

  it("neutralises spreadsheet formulas in subjects", () => {
    const csv = ticketsToCsv(["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"].map((subject, i) => ticket({ id: `ND-${i}`, subject })));
    expect(csv).toContain("ND-0,'=1+1,");
    expect(csv).toContain("ND-1,'+1,");
    expect(csv).toContain("ND-2,'-1,");
    expect(csv).toContain("ND-3,'@SUM(A1),");
    expect(csv).toContain("ND-4,'\tx,");
    expect(csv).toContain('ND-5,"\'\rx",');
  });

  it("quotes after the formula prefix is added", () => {
    expect(ticketsToCsv([ticket({ subject: '=A,"B"' })])).toContain(`ND-1001,"'=A,""B""",`);
  });
});

describe("sortForExport", () => {
  it("orders oldest first and breaks ties by the numeric id", () => {
    const sorted = sortForExport([
      ticket({ id: "ND-1010", createdAt: "2026-11-27T09:30:00.000Z" }),
      ticket({ id: "ND-1002", createdAt: "2026-11-27T09:30:00.000Z" }),
      ticket({ id: "ND-1500", createdAt: "2026-11-26T09:30:00.000Z" }),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(["ND-1500", "ND-1002", "ND-1010"]);
  });
});
