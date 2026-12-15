import json, copy
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
import store, app, reprice


@pytest.fixture
def sample(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "ROOT", tmp_path)
    monkeypatch.setenv("REVIEW_KEY", "test-review-password")
    monkeypatch.setenv("VIEW_KEY", "test-view-password")
    return json.loads(Path("reprice.json").read_text())


def save(data):
    k = store.submit({"reprice": data})
    assert store.work()
    r = store.read(k, True)
    assert r["state"] == "review", r["error"]
    return r


def test_authenticated_round_trip(sample):
    client = TestClient(app.api)
    assert client.get("/api/reprice").status_code == 401
    url = "/api/reprice"
    auth = ("reviewer", "test-review-password")
    headers = {"X-Workspace": "1"}
    assert client.post(url, json=sample, auth=auth).status_code == 403
    assert (
        client.post(
            url, json=sample, auth=("viewer", "test-view-password"), headers=headers
        ).status_code
        == 403
    )
    key = client.post(url, json=sample, auth=auth, headers=headers).json()["id"]
    store.work()
    assert client.get("/api/jobs", auth=auth).json()["jobs"][0]["id"] == key
    r = store.read(key)
    assert r["state"] == "review"
    first = r["result"]["rows"][0]["id"]
    store.decide(key, "reviewer", 0, "hold", first, "Check evidence")
    with pytest.raises(ValueError):
        store.decide(key, "reviewer", 0, "accept", first, "Race")
    with pytest.raises(ValueError):
        store.decide(key, "reviewer", 1, "approve")
    assert client.get("/api/jobs/" + key + "/rows.csv", auth=auth).status_code == 200


def test_pure_analysis_matches_worker(sample):
    assert reprice.analyse(sample)["rows"] == save(sample)["result"]["rows"]


def test_rules_and_immutable_original(sample):
    old = copy.deepcopy(sample)
    rows = reprice.analyse(sample)["rows"]
    assert [r["finding"] for r in rows] == [
        "Unchanged",
        "Reprice",
        "Substitution",
        "Engineering",
    ]
    assert "Ramp" in [p["sku"] for p in rows[2]["lines"]]
    assert rows[3]["revised"] is None
    assert sample == old
    assert reprice.document(rows[2]).startswith(b"%PDF")
    assert reprice.analyse(sample)["rows"] == rows


def test_conflicting_revision(sample):
    sample["proposed"]["revision"] = sample["issued"]["revision"]
    with pytest.raises(ValueError):
        reprice.analyse(sample)


def test_tampered_original(sample):
    sample["quotes"][0]["total"] = 0
    with pytest.raises(ValueError):
        reprice.analyse(sample)


def test_replay_and_approval(sample):
    client = TestClient(app.api, headers={"X-Workspace": "1"})
    client.auth = ("reviewer", "test-review-password")
    key = client.post("/api/reprice", json=sample).json()["id"]
    store.work()
    assert client.post("/api/reprice", json=sample).json()["id"] == key
    url = f"/api/reprice/{key}/proposal/"
    assert client.get(url + "2").status_code == 409
    for revision, item in enumerate(store.read(key)["result"]["rows"][1:]):
        store.decide(key, "reviewer", revision, "accept", item["id"], "Checked")
    store.decide(key, "reviewer", 3, "approve")
    assert client.get(url + "2").content.startswith(b"%PDF")
    assert client.get(url + "3").status_code == 409
