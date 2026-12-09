# Ticket list CSV export: contract

Status: proposed. Contract only; the endpoint is implemented in NDDW1-17.

Sources: NDDW1-8 (finance, same filters), NDDW1-5 (audit: id, subject, status,
priority, created time, SLA due time), NDDW1-4 (status and tag filters),
NDDW1-3 (quarterly review), problem ticket NDDW1-12.

## Endpoint

`GET /tickets/export.csv`, next to `GET /tickets`. It is read-only and returns
the whole filtered result in one response. It takes no `page` or `pageSize`.

## Columns

Header row first, then one row per ticket, in this order:

| # | Header | Ticket field | Format |
| --- | --- | --- | --- |
| 1 | `id` | `id` | e.g. `ND-1001` |
| 2 | `subject` | `subject` | free text |
| 3 | `status` | `status` | `open`, `pending` or `solved` |
| 4 | `priority` | `priority` | `P1` to `P4` |
| 5 | `created_at` | `createdAt` | ISO 8601 UTC |
| 6 | `sla_due_at` | `dueAt` | ISO 8601 UTC |

No other fields are exported: not `body`, `tags` or `customer`. Adding a column
later is a contract change and goes at the end, so existing consumers keep
working.

## Filters

The export uses the same filter semantics as `GET /tickets` (it shares
`searchTickets`), so the file matches what the list view shows.

| Query | Rows exported |
| --- | --- |
| none | every ticket |
| `status=<s>` | tickets with that status |
| `tag=<t>` | tickets whose tags include `<t>` (exact match) |
| `status=<s>&tag=<t>` | tickets matching both (AND) |

- `status` must be `open`, `pending` or `solved`. Any other value returns `400`
  `{"error":"unknown status"}`, as the list does.
- The free-text `q` filter is out of scope for v1. The export ignores `q`
  rather than failing. Customers asked only for status and tag (NDDW1-4,
  NDDW1-8).
- A filter that matches nothing returns `200` with the header row only.
- Order: oldest first, by `createdAt`, ties broken by the numeric part of
  `id`. The order is stable so repeated exports can be compared.

## Format

- Syntax: RFC 4180. Fields are separated by `,`. Rows end with `CRLF`,
  including the last row.
- Quoting: a field is wrapped in `"` when it contains `,`, `"`, `CR` or `LF`.
  A `"` inside a quoted field is written as `""`. Newlines inside `subject`
  are kept as-is inside the quotes.
- Formula injection: if a field starts with `=`, `+`, `-`, `@`, `TAB` or `CR`,
  a single `'` is put in front of it, before quoting, so spreadsheets treat it
  as text. This applies to `subject`, the only free-text column.
- Encoding: UTF-8, no byte order mark.
  `Content-Type: text/csv; charset=utf-8`.
- Dates: ISO 8601 in UTC with milliseconds and a `Z` suffix, for example
  `2026-11-27T09:30:00.000Z`. This is the value the store already holds
  (`Date.toISOString()`), so no conversion is applied. No local time zones.
- Empty values: none expected. All six fields are always set.
- Filename: `Content-Disposition: attachment; filename="tickets-<UTC date>.csv"`,
  for example `tickets-2026-12-09.csv`. The date is the day of the export in
  UTC. Filters are not part of the filename.

## Row limit

The export is capped at **50,000 rows** and is not streamed in v1.

- Why a cap: the store is in memory and `createApi` returns a complete response
  body, so a streaming design would need a different handler shape. The cap
  keeps the response bounded. The largest ask so far is one quarter of tickets
  for one customer (NDDW1-5).
- Over the cap: no silent truncation. The response is `422`
  `{"error":"too many rows; narrow the filters","limit":50000,"matched":<n>}`.
  A partial file that looks complete is worse for an audit than an error.
- Revisit streaming when the store moves out of memory or a real customer hits
  the cap.

## Out of scope

Authentication and per-customer tenancy of the export (it follows whatever
`GET /tickets` does), scheduled exports, other formats such as XLSX, and
the `q` filter.
