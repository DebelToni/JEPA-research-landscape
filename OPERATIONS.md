# Operations

## Private runtime

`runtime/` is excluded from Git. It owns the SQLite catalogue, downloaded source artifacts, normalized documents, model responses, extraction checkpoints, model configuration, run receipts, deployment recovery and immutable site releases. Preserve it independently of the public source repository. The public dataset is reproducible from this state but is not a replacement for the evidence cache or source ledger.

The deployed origin serves static published files and a read-only agent API over that same snapshot, using the existing public tunnel connector. There is no public processing endpoint. The selected connector/DNS configuration and exact rollback objects are retained privately under `runtime/deploy/`; do not commit them.

## Model adapter

`scripts/model-call.mjs` takes one bounded JSON request on stdin and returns response text, stop status and actual provider-returned usage. It loads no personal agent session, tools, resource loader or context files. Historically it resolved the selected Codex OAuth account through `ModelRuntime`; verify the migrated adapter and deployment before processing live papers.

Use the installed Pi Next `createProxyProvider` only. Configure these variables in an ignored env file:

| Variable | Meaning |
| --- | --- |
| `JEPA_PROVIDER` | `codex-proxy` |
| `JEPA_PROFILE_PATH` | JSON `{model, thinking, serviceTier}` resolved from the operator's model policy |
| `JEPA_PI_RELEASE` | Installed Pi Next directory providing `createProxyProvider` |
| `JEPA_PROXY_URL` | Loopback HTTP origin of the proxy |
| `JEPA_PROXY_TOKEN_FILE` | Owner-only file containing the synthetic local proxy bearer, never an upstream OAuth token |
| `JEPA_CHUNK_CHARS` | Document chunk size; deployment uses 45000 |
| `JEPA_MAX_TOKENS` | Per-call output cap; deployment uses 16000 |

Calls use tool-free, immediate native Codex Responses SSE. They are connection-bound, with no durable replay; an interrupted request can have an unknown upstream outcome. The proxy owns policy and upstream routing, including any permitted routing decisions. JEPA must not access upstream credentials directly, use API keys as substitutes, or implement its own account rotation, provider switching or paid-API fallback. Missing configuration or model resolution fails visibly. Do not publish bearer values, private paths or proxy addresses.

Provider usage may include catalog-estimated dollar costs. These are **not subscription charges**. Run receipts retain token/call usage and mark charges unknown. The operator's actual subscription observations govern continuation. No Codex usage cap was requested for the first night's work; duration limits bound process lifecycle, not token spending.

## Discovery and quotas

`config/queries.json` and `config/seeds.json` are the editable discovery inputs. Each arXiv search invocation retrieves one page and saves its cursor. Repeat it to continue. Exhausted searches require a new overlapping date-window query for refresh. The CLI does not claim to have exhausted every configured query automatically.

`discover --source local --file metadata.jsonl --query JEPA --limit N` reads an existing arXiv metadata snapshot sequentially and filters title/abstract/categories before ingestion. Its persistent cursor is scoped to the original file and query; each call imports at most N matching records and scans at most 100,000 lines. Repeat to continue. No giant snapshot is fetched automatically.

OpenAlex reads `OPENALEX_API_KEY` from an explicitly supplied env file/environment and has a conservative local allocation of at most 20 requests per UTC day. Shared account consumption remains external. Free daily balance is distinct from prepaid/one-time balance: zero prepaid credit must not pause a positive free allocation. HTTP 429s persist a pause. Forward-citation queries require a resolved OpenAlex ID; `HTTPSources.openalex_resolve` accepts only an explicit arXiv-location match, not title similarity alone.

`discover --source cached-graph --file GRAPH.sqlite3 --limit 1000` reuses bounded topic matches from retained scholarly `index_snapshots`. It opens an immutable, query-only source connection, refuses uncheckpointed WAL, makes no network calls and never imports or starts the source application's workers. Cached arXiv hints alone do not establish identity.

`review-identities --seconds 180 --limit 20` generates cached, append-only AI proposals for conflicting IDs or matching titles/authors. It does not merge works, modify scientific appraisals or turn bibliographic similarity into confirmed identity. Conflicting identities are held out of public exports pending resolution.

AlphaXiv is optional and explicitly skipped without `ALPHAXIV_API_KEY`. Do not substitute its default AI paper report for original text. The current adapter uses official MCP discovery only.

Bibliography extraction is available as `jepa.citations.ingest_bibliographies(Store(...))`. It reads acquired HTML bibliographies and creates only explicit arXiv-link edges, preserving observed provider provenance. New linked papers need metadata hydration and screening before extraction.

## Processing and recovery

`run --seconds N --workers M` owns a finite process set; N must be at most eight hours. Workers have no ambient shell tools and parsers are filesystem/network restricted. Run again to resume valid chunk checkpoints. `--ids` scopes a run to work UUIDs/arXiv IDs; `--retry-failed` explicitly requeues failures. Partial attempts are not silently discarded, and failed retries do not replace a good previous extraction.

Python workers pin imported code until they exit. Do not assume source edits update a running worker. New prompt/parser/model revisions need explicit reprocessing with matching cache provenance. Preserve old source/record revisions; do not edit raw evidence in place. New document caches include parser versions. Legacy detailed extractions are interpreted against their original normalization with `interpret_existing`, retaining the old record privately and publishing only findings and selected results. SIGTERM checkpoints/stops an owned processing run; it does not erase valid chunks.

Review `runtime/runs/`, source cursor/quota tables and per-extraction failure receipts. `uv run python scripts/usage-report.py` produces the deduplicated private pipeline-usage receipt; it excludes development agents and calls without returned usage. A deadline interruption can leave remote completion/usage unknown; an aborted local call does not prove the provider stopped immediately. Provider/configuration errors stop the run rather than repeatedly attempting the remaining queue. Output-length, validation and per-call timeout failures remain local. Parser and PDF children are bound to parent lifetime with Linux parent-death signals. Cached chunks retain separate generation and current-validation hashes; older missing generation metadata is explicitly unknown. No scheduling timer is installed.

## Taxonomy and curated exports

`src/jepa/taxonomy.json` is the vocabulary authority. Keep category IDs stable, never let a model create new categories, and bump the taxonomy version for a definition/hierarchy change. Assigned IDs are approved leaves (up to four per paper); parents are unique-paper rollups. Free-form extraction keywords remain search text, not taxonomy dimensions.

`category_revisions` stores append-only decisions pinned to the work manifestation and taxonomy version, with rationale, input provenance and AI/human-review state. Changing a paper version does not silently inherit its old classification. `classified`, `needs_review`, `insufficient_metadata` and `pending` are distinct from relevance, extraction completeness and evidence quality. Identifier-only discoveries remain insufficient-metadata records until hydrated. Legacy `works.topics` and extraction-revision tags remain private raw history; public `topics` is a compatibility view of canonical category paths.

`classify --seconds N --workers 4` backfills unclassified metadata/summary records independently of document extraction. An isolated bad batch is retried once; repeated batch failures leave work pending. A later call resumes remaining work. Future screening returns controlled categories directly; CLI `run` executes a bounded classification preflight in a separate process before creating parser workers. This process boundary avoids inheriting HTTP/model-thread allocator arenas into parser sandboxes. Existing running workers retain their imported code, but cannot overwrite the separate curated classification table.

Exports use one consistent SQLite read transaction across metadata, current extraction revisions, classifications and edges, then release it before writing files. The current-paper JSONL, taxonomy, normalized memberships/findings/results and data dictionary are hashed together in the manifest. Composite keys preserve paper/version and finding identity. No automatic cross-paper equivalence of metrics, datasets or protocols is asserted. Keep prior extraction/classification revisions and public releases; a taxonomy migration is not permission to rewrite scientific evidence.

## Public agent API

`/llms.txt` is the agent entry point; `/openapi.json` is the OpenAPI 3.1 contract. `/api/search`, `/api/taxonomy`, `/api/facets`, `/api/papers/{work_id}` and its `/citations` subresource read only the published catalogue. They do not import the working store, acquire sources or run models. The catalogue's manifest hash is checked before constructing an in-memory SQLite FTS5 index. Static serving and extraction remain separate processes.

Each response pins one resolved publication directory. The cache reloads when the publication symlink changes; clients can pin the returned catalogue hash and receive 409 rather than silently mixing versions. Search output is compact and bounded, query operators are treated as plain words, and invalid/unknown/repeated parameters return JSON errors. Missing scores never become zero. The origin bounds concurrent connections to 32 and idle socket waits to 10 seconds; overload returns 503 with Retry-After without blocking the accept loop. The timeout is not an absolute request deadline: keep the origin loopback-only behind the existing Cloudflare proxy. Public reads permit credential-free CORS, including ETag and Retry-After headers.

Snapshot construction precomputes category ancestors/counts, summaries and facets. Serialized API responses use a 32 MiB / 256-entry LRU cache, keyed by resolved release and request; entries above 1 MiB are not retained. Gzip and ETag/304 reduce transferred bytes. Mutable publication aliases retain `no-cache`; errors and health use `no-store`, while hashed assets remain immutable. Date-only validators are ignored because second-resolution timestamps cannot distinguish rapid publications.

Per-client token buckets allow 20 requests/second (burst 80) and 8 MiB/second (burst 64 MiB), returning JSON 429 with Retry-After. Large responses can incur byte debt instead of becoming permanently undownloadable. HEAD/304 do not consume byte budget. Client identity comes from Cloudflare's `CF-Connecting-IP` only over the loopback peer, with IPv6 grouped by /64; local callers and same-zone Workers are within this trust boundary. At most 4096 client buckets remain in memory and no visitor paths/queries/IPs are logged by the origin. These fairness controls do not defeat distributed attacks; Cloudflare protections and global admission remain necessary. The systemd unit additionally bounds resident resources with MemoryMax=768M, TasksMax=64 and LimitNOFILE=512; reassess index memory before substantially larger publications.

The frontend build derives a compact `catalog-index.json` retrieval view from the canonical export, then loads the full individual record on paper pages. It is a UI projection, not an analytical table. Filters remain disabled until hydration, preventing lost early selections while data loads.

Agent routes and instructions are served by Python, not copied into the static build. Code changes require restarting **only `jepa-landscape-site.service`**; data promotion still needs no restart. Verify the API with both a standard Python HTTP client and a browser/client fetch, along with the existing site checks.

Cloudflare has a narrowly scoped custom rule skipping only Browser Integrity Check for GET/HEAD/OPTIONS on this hostname's public API/data, instructions, catalogue, paper pages, methodology, assets, robots and sitemap routes. BIC otherwise rejects Python's default User-Agent. Managed WAF/DDoS protections and other hostnames retain their existing behavior. Private configuration/recovery evidence is in `runtime/deploy/agent-api-edge-audit/` and `runtime/deploy/performance-edge-audit/`; rollback restores only our rule, not the shared ruleset.

API tests run as an isolated subprocess from `tests/test_api.py`; the detailed HTTP cases live in `tests/api_cases.py`. This keeps HTTP-thread allocator arenas out of subsequent parser tests' inherited address-space limit without weakening the parser sandbox.

## Publication

```sh
uv run jepa export
(cd site && npm run build)
uv run python scripts/publish.py
```

The exporter strips legacy row transcriptions, verbatim evidence quotations, private processing state and raw abstracts. Export backups live in private `runtime/export-backups/`, never under Vite's `public/` tree. Git ignore rules do not prevent Vite from copying a directory into the build. It validates URLs, scans for private paths/credential-like content and hashes every public data file. The publisher checks hashes and rejects unexpected build roots, unmanifested data, legacy experiment rows, hidden files and symlinks before copying a complete build. It generates deterministic gzip representations under an internal `.http/` directory in the staging release, leaving canonical data and its manifest unchanged. Direct HTTP access to that directory is forbidden; gzip is negotiated on the original URLs. All representations participate in the immutable release hash before promotion into `runtime/releases/` and atomic replacement of `runtime/published`. The static origin needs no restart for a new release. Retain the previous release for rollback; point the publication symlink back atomically to reverse a promotion.

Before promotion, run unit, build and browser tests, inspect representative records and review the export. After promotion, verify `/healthz`, the catalogue, a paper's HTML/JSON/evidence, graph and search on desktop/mobile. The uptime probe checks only read-only origin/public responses and startup, not scientific correctness or processing progress.

Public source commits do not publish new data automatically. CI uses synthetic fixtures and does not receive credentials or invoke models. GitHub issues are the initial correction channel; there is no public upload or execution surface.
