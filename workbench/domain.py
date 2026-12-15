"""Discrete quoting with a CP-SAT feasibility model and itemised totals."""

from pathlib import Path
import json, csv
from ortools.sat.python import cp_model
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4

NAME = "Variant Lab"
SAMPLE = json.loads(Path(__file__).with_name("sample.json").read_text())


def integer(x, limit=10**9):
    if type(x) != int or not 0 <= x <= limit:
        raise ValueError("Out of range integer")
    return x


def solve(d, limit=12):
    items = d["parts"]
    selections = d["selected"]
    locked = d.get("locked", [])
    qty = integer(d.get("quantity", 1), 10000)
    if qty == 0 or not 1 <= len(items) <= 400:
        raise ValueError("Invalid order or catalogue size")
    model = cp_model.CpModel()
    index = {p["sku"]: p for p in items}
    groups = sorted({p["group"] for p in items})
    if len(index) != len(items) or set(groups) != set(selections):
        raise ValueError("Unique SKUs and one selection per group required")
    choices = {k: model.new_bool_var(k) for k in index}
    reasons = []
    for group in groups:
        options = [k for k, v in index.items() if v["group"] == group]
        if selections[group] not in options:
            raise ValueError("Selection belongs to a different group")
        model.add_exactly_one(choices[k] for k in options)
    chosen = set(selections.values())
    for sku, part in index.items():
        integer(part["cents"])
        if integer(part["stock"]) < qty:
            model.add(choices[sku] == 0)
            if sku in chosen:
                reasons.append(sku + " insufficient stock")
        for other in part.get("requires", []):
            model.add_implication(choices[sku], choices[other])
            if sku in chosen and other not in chosen:
                reasons.append(sku + " requires " + other)
        for other in part.get("excludes", []):
            model.add(choices[sku] + choices[other] <= 1)
            if sku in chosen and other in chosen:
                reasons.append(sku + " excludes " + other)
    for rule in d.get("capacities", []):

        def weight(k):
            return integer(index[k].get(rule["load"], 0)) - integer(
                index[k].get(rule["capacity"], 0)
            )

        model.add(sum(weight(k) * var for k, var in choices.items()) <= 0)
        if sum(weight(k) for k in chosen) > 0:
            reasons.append("Exceeds " + rule["capacity"])
    for group in locked:
        model.add(choices[selections[group]] == 1)
    cost = sum(index[k]["cents"] * v for k, v in choices.items())
    penalty = sum(p["cents"] for p in items) + 1
    model.minimize(cost + penalty * sum(1 - choices[k] for k in chosen))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 2
    solver.parameters.num_search_workers = 1
    rows = []
    discount = integer(d.get("discount_bps", 0), 10000)
    tax = integer(d.get("tax_bps", 0), 10000)
    for _ in range(limit):
        state = solver.solve(model)
        if state == cp_model.INFEASIBLE:
            break
        if state != cp_model.OPTIMAL:
            raise ValueError(
                "Solver deadline. Narrow the catalogue or lock more groups."
            )
        keys = sorted(k for k in choices if solver.value(choices[k]))
        subtotal = sum(index[k]["cents"] for k in keys) * qty
        reduction = (subtotal * discount + 5000) // 10000
        vat = ((subtotal - reduction) * tax + 5000) // 10000
        total = subtotal - reduction + vat
        changes = len(chosen - set(keys))
        rows.append(
            dict(
                id=json.dumps(keys),
                subject=" / ".join(keys),
                issue=False,
                finding=f"{changes} changes · C${total / 100:,.2f}",
                evidence=f"{qty} units · subtotal {subtotal / 100:.2f} · discount {reduction / 100:.2f} · tax {vat / 100:.2f}",
                total=total,
                parts=[index[k] for k in keys],
                quantity=qty,
                subtotal=subtotal,
                discount=reduction,
                tax=vat,
            )
        )
        model.add(sum(choices[k] for k in keys) < len(keys))
    if reasons:
        rows.insert(
            0,
            dict(
                id="requested",
                subject="Requested configuration",
                issue=True,
                finding="Incompatible",
                evidence=" · ".join(reasons),
            ),
        )
    plans = [r for r in rows if not r["issue"]]
    if not plans:
        rows.append(
            dict(
                id="locked",
                subject="No feasible configuration",
                issue=True,
                finding="Review inventory or locks",
                evidence=", ".join(locked),
            )
        )
    return {
        "metrics": {
            "Alternatives shown": len(plans),
            "Parts": len(items),
            "Best quote": "C$%.2f" % (plans[0]["total"] / 100)
            if plans
            else "Unavailable",
            "Order size": qty,
        },
        "rows": rows,
    }


def process(data, out):
    r = solve(data)
    best = next((p for p in r["rows"] if not p["issue"]), None)
    if best:
        pdf = canvas.Canvas(str(out / "quote.pdf"), pagesize=A4)

        def header():
            pdf.setFont("Helvetica-Bold", 22)
            pdf.drawString(40, 788, "Variant Lab   /   Draft quote")
            pdf.setFont("Helvetica", 11)
            pdf.drawString(
                40,
                757,
                "CAD  |  Subject to inventory confirmation  |  Quantity "
                + str(best["quantity"]),
            )
            return 715

        y = header()
        with (out / "bill-of-materials.csv").open("w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["SKU", "Quantity", "Cost cents", "Available"])
            for p in best["parts"]:
                if y < 155:
                    pdf.showPage()
                    y = header()
                sku = p["sku"]
                w.writerow(
                    [
                        "'" + sku
                        if sku.lstrip().startswith(("=", "+", "-", "@"))
                        else sku,
                        best["quantity"],
                        p["cents"],
                        p["stock"],
                    ]
                )
                pdf.drawString(40, y, sku[:45])
                pdf.drawRightString(
                    550, y, "%.2f" % (best["quantity"] * p["cents"] / 100)
                )
                y -= 22
        for label in ["subtotal", "discount", "tax", "total"]:
            pdf.drawString(40, y, label.title())
            pdf.drawRightString(550, y, "%.2f" % (best[label] / 100))
            y -= 20
        pdf.save()
    return r


def inspect_data(
    parts: list[dict], selected: dict, locked: list[str], quantity: int = 1
) -> dict:
    """Find compatible in-stock quotes while preserving locked product groups."""
    return solve(dict(parts=parts, selected=selected, locked=locked, quantity=quantity))
