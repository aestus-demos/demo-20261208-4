const SCRIPT = String.raw`
const STATUS_LABELS = { open: "Open", pending: "Pending", solved: "Solved" };
const form = document.getElementById("filters");
const statusInput = document.getElementById("status");
const tagInput = document.getElementById("tag");
const rows = document.getElementById("rows");
const summary = document.getElementById("summary");
const listError = document.getElementById("list-error");
const exportButton = document.getElementById("export");
const exportStatus = document.getElementById("export-status");

// The filters currently applied to the list; Export uses these, not unsaved input.
let applied = { status: "", tag: "" };

function query(filters) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.tag) params.set("tag", filters.tag);
  return params;
}

async function errorMessage(res) {
  try {
    const data = await res.json();
    if (data && typeof data.error === "string") return data.error;
  } catch {
    // not JSON
  }
  return "request failed (" + res.status + ")";
}

async function loadList() {
  listError.hidden = true;
  summary.textContent = "Loading tickets…";
  rows.replaceChildren();
  try {
    const res = await fetch("/tickets?" + query(applied));
    if (!res.ok) throw new Error(await errorMessage(res));
    const page = await res.json();
    for (const t of page.items) {
      const tr = document.createElement("tr");
      for (const value of [t.id, t.subject, STATUS_LABELS[t.status] || t.status, t.priority, t.tags.join(", ")]) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      rows.append(tr);
    }
    summary.textContent = "Showing " + page.items.length + " of " + page.total + " tickets";
  } catch (error) {
    summary.textContent = "";
    listError.textContent = "Could not load tickets: " + (error instanceof Error ? error.message : "network error");
    listError.hidden = false;
  }
}

async function exportCsv() {
  exportButton.disabled = true;
  exportStatus.className = "";
  exportStatus.textContent = "Exporting…";
  try {
    const res = await fetch("/tickets/export.csv?" + query(applied));
    if (!res.ok) throw new Error(await errorMessage(res));
    const disposition = res.headers.get("content-disposition") || "";
    const match = /filename="([^"]+)"/.exec(disposition);
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = match ? match[1] : "tickets.csv";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    exportStatus.textContent = "Export downloaded.";
  } catch (error) {
    exportStatus.className = "error";
    exportStatus.textContent = "Export failed: " + (error instanceof Error ? error.message : "network error");
  } finally {
    exportButton.disabled = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  applied = { status: statusInput.value, tag: tagInput.value.trim() };
  exportStatus.textContent = "";
  loadList();
});
exportButton.addEventListener("click", exportCsv);
loadList();
`;

/** The ticket list page: filters, the list, and a one-click Export CSV button. */
export function renderTicketListPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northwind Desk: tickets</title>
<style>
body { font-family: system-ui, sans-serif; margin: 2rem auto; max-width: 56rem; padding: 0 1rem; }
form, .toolbar { display: flex; gap: 0.75rem; align-items: end; flex-wrap: wrap; margin-bottom: 1rem; }
label { display: grid; gap: 0.25rem; font-size: 0.875rem; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 0.4rem 0.6rem; border-bottom: 1px solid #ddd; }
.error { color: #b00020; }
[hidden] { display: none; }
</style>
</head>
<body>
<h1>Tickets</h1>
<form id="filters">
  <label>Status
    <select id="status" name="status">
      <option value="">All</option>
      <option value="open">Open</option>
      <option value="pending">Pending</option>
      <option value="solved">Solved</option>
    </select>
  </label>
  <label>Tag
    <input id="tag" name="tag" type="text" autocomplete="off">
  </label>
  <button type="submit">Apply filters</button>
</form>
<div class="toolbar">
  <button id="export" type="button">Export CSV</button>
  <span id="export-status" role="status" aria-live="polite"></span>
</div>
<p id="summary" role="status" aria-live="polite"></p>
<p id="list-error" class="error" role="alert" hidden></p>
<table>
  <thead><tr><th>ID</th><th>Subject</th><th>Status</th><th>Priority</th><th>Tags</th></tr></thead>
  <tbody id="rows"></tbody>
</table>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
