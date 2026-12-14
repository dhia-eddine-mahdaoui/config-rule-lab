# Variant Lab

## Build an order that engineering can fulfil

Sales staff select components and quantities, lock requirements and compare available configurations. The quote includes a PDF and a bill of materials with per-unit prices and stock. Selecting another alternative recalculates the quote for that choice.

![Variant Lab review workspace](workbench/docs/workspace.png)

[Mobile view](workbench/docs/mobile.png) · [Integration results](workbench/docs/verification.json) · [Example input](workbench/sample.json) · [Workflow tests](workbench/test_flow.py)

## Start locally

Use Python 3.12 on Linux. The API and worker share a local SQLite database. Use a fresh, private workspace for each installation.

```bash
cd workbench
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.lock
python -m pytest -q
export REVIEW_KEY="$(openssl rand -hex 18)"
echo "$REVIEW_KEY"
python app.py sample
python app.py serve
```

Open http://127.0.0.1:8080 and sign in as reviewer with the generated key. Use at least 16 random ASCII characters per key. Set a different VIEW_KEY to enable a read-only viewer. Keep this behind localhost or an SSH tunnel. The roles use shared HTTP Basic credentials. This is a single-team reference deployment without individual identity management.

For Docker, set REVIEW_KEY and run `docker compose up --build` inside workbench. Visit http://127.0.0.1:8812. Compose gives the API and separate worker one persistent volume.

## Model and pricing

The browser renders an interactive Three.js assembly. Drag to rotate and adjust the exploded view. The Raspberry Pi accessory illustration is schematic. Custom catalogues can supply size and colour values for individual component blocks. The 3D geometry is illustrative and does not validate mechanical clearance.

Each SKU belongs to one group. OR-Tools CP-SAT selects exactly one per group, excludes options with insufficient stock and enforces requirements, exclusions and locks. To constrain total demand add a capacities list containing objects with load and capacity keys. Each value names a numeric attribute on the items. The solver requires total load to stay within capacity.

The objective minimises changes first, cost second. A no-good constraint after each solution retrieves up to 12 alternatives. Every solution must be proven optimal within the per-solution time limit. Quantities, inventory and amounts use integers. Prices use CAD cents, discount and tax use basis points, rounded half up. There is no inventory reservation.

## Test evidence

Raspberry Pi publishes the M.2 HAT+ size constraints. The compact board accepts 2230, while the standard board accepts both 2230 and 2242. Prices, available units and finishes are fictional. The regression suite also covers empty inventory, incompatible locks and integer tax calculations. The stress report records eight groups with six options each.

## Review and recovery

Each input becomes a new queued run with a SHA-256 digest. A worker claims the run with an expiring lease and renews it during processing. The database rejects results from stale workers. Temporary failures have a three-attempt budget. Invalid input is retained for diagnosis. SQLite WAL is intended for one host.

The reviewer records a reason for acceptance or hold. Open exceptions and held rows prevent approval. Revision checks reject stale decisions. Reopen an approval to review it again. Replaying a prior input creates a linked run with an independent review history. It does not reverse external transactions. CSV files and domain artifacts are draft exports, accessible before approval. Uploaded inputs remain on local disk until the operator removes the workspace.

## Automation

Open /docs for OpenAPI. Send the X-Workspace header with value 1 on API writes. Use POST /api/jobs for a JSON document, GET /api/jobs/{key} for status and evidence, and POST /api/jobs/{key}/review for decisions. The CLI accepts `python app.py import path.json`, `list`, `show ID` and `worker`.

To use MCP over stdio set the working directory to workbench, use the virtual environment Python executable and arguments `app.py mcp`. The local process inherits access to the workspace. Use only trusted clients. It supports example, history, findings, compare_runs and inspect_data. The last tool executes domain analysis in memory. It never approves a run. The [MCP test](workbench/test_mcp.py) opens a real client session and exercises the tools.

## Deployment boundaries

Run this as a private local service. Expose only the loopback endpoint and use a trusted SSH tunnel for remote access. Do not put shared credentials on a public listener. Keep real identity data, financial records, keys, uploaded media, runtime databases and model weights out of version control. The worker stores original inputs and review notes. Use fictional records for demonstrations. The MCP process reads the same workspace as the API and must be run under a trusted OS account.

## Verification record

```json
{
  "source": "https://www.raspberrypi.com/products/m2-hat-plus/",
  "rules": "Compact excludes M.2 2242. Standard fits both sizes. All prices, inventory and finishes are examples.",
  "quote": {
    "Alternatives shown": 2,
    "Parts": 6,
    "Best quote": "C$272.38",
    "Order size": 4
  },
  "stress_test": {
    "theoretical_space": 1679616,
    "solutions_requested": 12,
    "elapsed_seconds": 0.956,
    "metrics": {
      "Alternatives shown": 12,
      "Parts": 48,
      "Best quote": "C$8.00",
      "Order size": 1
    }
  }
}
```

Independent work sample by Dhia Eddine Mahdaoui. No access to an employer’s internal systems.
