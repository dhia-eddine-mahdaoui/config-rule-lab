import { theme } from "./product.js";
export { theme };
export const title = "Review issued quotes",
  table = title,
  start = title,
  columns = ["Item", "Result", "Evidence"];
export const intro =
  "Load a reprice JSON file or edit the example below. Each run retains its own input and review history.";
export function fields(root, data, change, { el, fail }) {
  const label = el(root, "label", "Review issued quotes · JSON");
  const f = el(label, "input");
  f.type = "file";
  f.accept = ".json";
  f.onchange = async () => {
    try {
      const value = JSON.parse(await f.files[0].text());
      data.reprice =
        Object.keys(value).length === 1 && value.reprice
          ? value.reprice
          : value;
      change();
    } catch (e) {
      fail(e);
    }
  };
}
export function metrics(root, j, { el }) {
  for (const [k, v] of Object.entries(j.result.metrics)) {
    const box = el(root, "div");
    el(box, "small", k);
    el(box, "strong", v);
  }
}
export function cells(tr, r, { el, status }) {
  el(tr, "td", r.subject);
  status(tr, r);
  el(tr, "td", r.evidence);
}
export function detail(root, r, j, { el }) {
  el(root, "small", r.subject);
  el(root, "h2", r.finding);
  el(root, "p", r.evidence);
}
export function stage(root, j, { el }) {
  const b = j.source.reprice;
  el(
    root,
    "p",
    b.issued.revision +
      " → " +
      b.proposed.revision +
      " · Locked selections must survive every substitution.",
  );
}
export function inspect(root, r, j, { el, link, showMoney }) {
  el(
    root,
    "h3",
    showMoney(r.original, "C$") + " → " + showMoney(r.revised, "C$"),
  );
  el(root, "p", "Locked: " + (r.locked.join(", ") || "None"));
  for (const c of r.changes)
    el(
      root,
      "p",
      c.group +
        ": " +
        c.original +
        " → " +
        c.replacement +
        " (" +
        showMoney(c.unit_delta, "C$") +
        "/unit)",
    );
  if (j.state === "approved" && r.lines.length)
    link(
      root,
      "Download revised proposal",
      "/api/reprice/" + j.id + "/proposal/" + j.result.rows.indexOf(r),
    );
}
