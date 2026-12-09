import type { Ticket } from "./types.js";

export const EXPORT_ROW_LIMIT = 50_000;

const HEADER = ["id", "subject", "status", "priority", "created_at", "sla_due_at"];

function idNumber(id: string): number {
  return Number(id.replace(/^\D+/, ""));
}

/** Oldest first by createdAt, ties broken by the numeric part of the id. */
export function sortForExport(tickets: readonly Ticket[]): Ticket[] {
  return [...tickets].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return idNumber(a.id) - idNumber(b.id);
  });
}

/** Neutralises spreadsheet formulas: a leading `'` makes the cell text. */
function neutraliseFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** RFC 4180 quoting. */
function quote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Renders the contract columns as RFC 4180 CSV; every row, including the last, ends in CRLF. */
export function ticketsToCsv(tickets: readonly Ticket[]): string {
  const rows = tickets.map((t) => [t.id, neutraliseFormula(t.subject), t.status, t.priority, t.createdAt, t.dueAt]);
  return [HEADER, ...rows].map((row) => row.map(quote).join(",") + "\r\n").join("");
}
