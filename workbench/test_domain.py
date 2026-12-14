from domain import solve, SAMPLE
import pytest


def test_lock():
    r = solve(SAMPLE)
    assert all(
        any(p["sku"] == "M.2 2242" for p in row["parts"])
        for row in r["rows"]
        if not row["issue"]
    )


def test_sizes():
    r = solve(SAMPLE | {"locked": []})
    assert len([row for row in r["rows"] if not row["issue"]]) == 6


def test_inventory():
    assert solve(SAMPLE | {"quantity": 1000})["metrics"]["Alternatives shown"] == 0


def test_no_changes():
    r = solve(SAMPLE | {"locked": ["Adapter", "Drive"]})
    assert r["metrics"]["Best quote"] == "Unavailable"


def test_price():
    best = solve(SAMPLE)["rows"][1]
    assert (
        best["subtotal"] == 25600
        and best["discount"] == 1280
        and best["tax"] == 2918
        and best["total"] == 27238
    )


def test_discount():
    with pytest.raises(ValueError):
        solve(SAMPLE | {"discount_bps": 10050})


def test_large_space():
    d = {
        "parts": [
            dict(group=str(g), sku=f"{g}-{i}", stock=100, cents=i + 1)
            for g in range(7)
            for i in range(5)
        ],
        "selected": {str(i): f"{i}-1" for i in range(7)},
    }
    assert solve(d)["rows"][0]["total"] == 14
