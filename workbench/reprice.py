"""Replay issued quotes without changing their historical values."""

from domain import solve
import hashlib, json


def digest(v):
    return hashlib.sha256(
        json.dumps(v, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    ).hexdigest()


def analyse(batch: dict) -> dict:
    """Assess the effect of a replacement catalogue on saved quotes."""
    old, new = batch["issued"], batch["proposed"]
    if not 1 <= len(batch["quotes"]) <= 100:
        raise ValueError("1–100 quotes required")
    if old["revision"] == new["revision"] and digest(old) != digest(new):
        raise ValueError("Catalogue revisions must be immutable")
    rows = []
    seen = set()
    for q in batch["quotes"]:
        key = q["number"]
        if not isinstance(key, str) or not key.strip() or key in seen:
            raise ValueError("Unique quote numbers required")
        seen.add(key)
        args = {k: q[k] for k in ("quantity", "selected", "locked")}
        if not set(q["locked"]) <= set(q["selected"]):
            raise ValueError("Unknown lock")
        args.update({k: q.get(k, 0) for k in ["tax_bps", "discount_bps"]})

        def compute(c, selection):
            return solve(
                dict(**args, parts=c["parts"], capacities=c.get("capacities", []))
                | {"selected": selection},
                limit=1,
            )["rows"]

        issued = compute(old, q["selected"])[0]
        if issued["issue"]:
            raise ValueError("Original quote is invalid: " + key)
        if "total" in q and q["total"] != issued["total"]:
            raise ValueError("Original price mismatch: " + key)
        idx = {p["sku"]: p for p in new["parts"]}
        missing = [
            v for k, v in q["selected"].items() if idx.get(v, {}).get("group") != k
        ]
        reasons = ["Retired option " + v for v in missing]
        if set(q["selected"]) != {p["group"] for p in new["parts"]}:
            reasons.append("Configuration groups changed")
        candidate = None
        if not reasons:
            plans = compute(new, q["selected"])
            reasons = [r["evidence"] for r in plans if r["issue"]]
            candidate = next((p for p in plans if not p["issue"]), None)
        changes = []
        if candidate:
            chosen = {p["group"]: p for p in candidate["parts"]}
            for p in issued["parts"]:
                n = chosen[p["group"]]
                if p["sku"] != n["sku"] or p["cents"] != n["cents"]:
                    changes.append(
                        dict(
                            group=p["group"],
                            original=p["sku"],
                            replacement=n["sku"],
                            unit_delta=n["cents"] - p["cents"],
                        )
                    )
        kind = (
            "Engineering"
            if not candidate
            else "Substitution"
            if reasons
            else "Reprice"
            if changes
            else "Unchanged"
        )
        delta = candidate["total"] - issued["total"] if candidate else None
        evidence = " · ".join(reasons) or ("CAD %+.2f" % (delta / 100))
        rows.append(
            dict(
                id=key,
                subject=key,
                issue=kind != "Unchanged",
                finding=kind,
                evidence=evidence,
                locked=q["locked"],
                changes=changes,
                original=issued["total"],
                revised=candidate["total"] if candidate else None,
                lines=candidate["parts"] if candidate else [],
                quantity=q["quantity"],
                fingerprint=digest([old, q]),
                proposal=digest([old, new, q]),
            )
        )
    return dict(
        rows=rows,
        metrics={
            k: sum(r["finding"] == k for r in rows)
            for k in ["Unchanged", "Reprice", "Substitution", "Engineering"]
        },
    )


def run(batch, out):
    r = analyse(batch)
    for key in ("issued", "proposed", "quotes"):
        (out / (key + ".json")).write_text(json.dumps(batch[key], indent=2))
    (out / "engineering.json").write_text(
        json.dumps([x for x in r["rows"] if x["finding"] == "Engineering"], indent=2)
    )
    return r


def document(row):
    import io
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.lib.pagesizes import A4

    buf = io.BytesIO()
    c = Canvas(buf, pagesize=A4, invariant=1)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(42, 760, "Revised proposal  /  " + row["subject"][:24])
    c.setFont("Helvetica", 10)
    c.drawString(
        42,
        733,
        "CAD    /    Units: "
        + str(row["quantity"])
        + "    /    "
        + row["proposal"][:20],
    )
    y = 680
    for p in row["lines"]:
        if y < 110:
            c.showPage()
            y = 760
        c.drawString(42, y, p["group"][:24])
        c.drawString(208, y, p["sku"][:30])
        c.drawRightString(540, y, "%.2f" % (p["cents"] / 100))
        y -= 22
    c.drawString(42, y - 16, "Order total after discount and tax")
    c.drawRightString(540, y - 16, "%.2f" % (row["revised"] / 100))
    c.save()
    return buf.getvalue()
