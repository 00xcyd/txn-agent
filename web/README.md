# txn-agent ops console

A SvelteKit 5 + TypeScript console for the txn-agent FastAPI service: pending approvals,
the policy gate's reasoning, runs, and the append-only audit trail in one screen.

![txn-agent ops console](../docs/ops-console.png)

Live demo: <https://00xcyd.github.io/txn-agent/> — seeded data, no backend.

It ships in two modes:

- **Live** — talks to the service at the same origin with a tenant `X-API-Key`, reads
  `/v1/ops/state`, and resolves approvals through `POST /v1/approvals/{id}`.
- **Demo** — a seeded in-memory dataset so the console can be published as a static site
  with no backend. Decisions update the seeded runs and audit trail for the session and
  reset on reload.

## Quick start

### Served by FastAPI at `/ops`

```bash
cd web
npm ci
npm run build:ops        # writes web/build with paths.base = /ops
cd ..
uvicorn txn_agent.service:app --port 8080
open http://localhost:8080/ops
```

`txn_agent.service` mounts `web/build` automatically when `web/build/index.html` exists.
If it has not been built, `/ops` falls back to the dependency-free single-file console in
`service.py`. Restart the service after building.

Point the service at a different build directory with `TXN_OPS_DIR`:

```bash
TXN_OPS_DIR=/srv/txn-ops uvicorn txn_agent.service:app --port 8080
```

### Local development

```bash
# terminal 1
uvicorn txn_agent.service:app --port 8080

# terminal 2
cd web
npm install
npm run dev             # http://localhost:5173, proxies /v1 and /healthz to :8080
```

The Vite proxy targets `http://127.0.0.1:8080` by default. Override it when the service
runs elsewhere:

```bash
TXN_API=http://127.0.0.1:8090 npm run dev
```

### Static demo

```bash
cd web
npm ci
npm run build:demo      # writes web/build-demo at the site root
python3 -m http.server 4173 --directory build-demo
open http://localhost:4173
```

Any static host works — the demo never calls the API. Serve over HTTP rather than
opening `index.html` from disk, since ES modules need an origin.

## API contract

| Action | Request | Used for |
| --- | --- | --- |
| Load state | `GET /v1/ops/state` with `X-API-Key` | `approvals`, `runs`, `audit` |
| Resolve approval | `POST /v1/approvals/{approval_id}` with `{"approved": true\|false}` | approve / deny |
| Probe service | `GET /healthz` | decide live vs. demo on load |

State is polled every 12 seconds in live mode and refreshed after every decision. The
tenant key is stored in `localStorage` under `txn.ops.key` and only sent to the origin
serving the console.

The console expects the API and UI to share an origin (FastAPI at `/ops`, or the Vite
proxy in development). No CORS middleware is added to the service.

## Keyboard

| Key | Action |
| --- | --- |
| `J` / `K` (or arrows) | Move between approvals |
| `A` | Approve the selected purchase |
| `D` | Deny the selected purchase |
| `R` | Refresh state |
| `C` | Open the connection panel |
| `Esc` | Close the connection panel |

## Build options

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPS_BASE` | `''` | SvelteKit `paths.base`; `npm run build:ops` sets `/ops` |
| `OPS_OUT` | `build` | Adapter output directory; `npm run build:demo` sets `build-demo` |
| `TXN_API` | `http://127.0.0.1:8080` | Vite dev proxy target |

## Structure

```
src/
  routes/+page.svelte           app shell: sidebar rail, header, stats, approvals, runs, audit
  app.css                       design tokens (palette, surfaces, status colours, type)
  lib/api.ts                    HttpApi client + live-service probe
  lib/demo.ts                   seeded OpsApi implementation
  lib/types.ts                  approval / audit / state shapes
  lib/format.ts                 money, time, decision and event formatting
  lib/components/
    ApprovalCard.svelte         line items, gate reasons, countdown, decisions
    AuditFeed.svelte            filterable timeline with raw JSON
    RunTable.svelte             run status, merchant, amount, last event
    ConnectionPanel.svelte      demo/live switch and API key entry
    Stat.svelte, Icon.svelte
```

`OpsApi` in `src/lib/types.ts` is the seam between the two modes: `getState()` and
`decide(id, approved)`. Adding a transport means implementing that interface, not
touching the components.

## Notes

- The key the console asks for is a **tenant key** for this service, not an LLM
  provider key. The service's checkout pipeline is deterministic, so no OpenAI,
  Groq, or NVIDIA key is involved. LLM keys only matter for `--llm` CLI runs.
- When the built-in demo tenant exists (`TXN_TENANTS` unset), `/v1/ops/config`
  advertises `demo-key` and the console connects with it on first load. Deployments
  built from `TXN_TENANTS` advertise nothing and still prompt for a key.
- The approval countdown is `requested_at + approval_timeout_s` from the service
  (default 300s). Expired approvals disable both actions — the gate fails closed.
- `npm run check` runs `svelte-check` with TypeScript strict mode; `npm run build:ops`
  is the build used by CI and the FastAPI mount.
