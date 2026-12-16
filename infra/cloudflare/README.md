# Cloudflare edge configuration

Cloudflare fronts the UI domains and the public API hostname. It is **not**
managed by Terraform (unlike everything under `terraform/`); it is configured
through the Cloudflare API/dashboard. This directory exists so the edge is at
least reviewable and reproducible in-repo rather than living only in the
Cloudflare account.

Keep this file in sync when you change anything at the edge.

## Why a Worker at all

Both origins are AWS Lambda **Function URLs**, which reject requests carrying a
foreign `Host` header. Cloudflare's standard proxy forwards the original `Host`
(overriding it at the origin is an Enterprise feature), so a plain proxied CNAME
to a Function URL returns errors/hangs. Each hostname therefore routes through a
Worker that re-issues the request as a subrequest to the `.on.aws` origin with
`Host`/SNI rewritten.

The practical consequence: **a serving hostname needs both a proxied DNS record
and a Worker route.** DNS alone gives you a hostname that hangs rather than one
that fails loudly, which is easy to miss when adding a domain.

## Account / zones

| | |
|---|---|
| Account | `e3f44e904f9ace6427b6a47cb28a3917` (T.havranek@gmail.com's Account) |

| Zone | ID | Plan | Role |
|---|---|---|---|
| `maive.eu` | `921f07a73f48aa3e80ac2cead44f76ec` | Free | Infrastructure zone: hosts `api.maive.eu` (the public API). The apex and `www` 301-redirect to `easymeta.org` (#571) |
| `spuriousprecision.com` | `104e1921be01913c74cc03e3d2bfda74` | Free | 301-redirects to `easymeta.org` |
| `easymeta.org` | `9cc1c18ae7cc9143320233d10fc78c87` | Free | **Canonical** address; the only zone that serves the app |

All three zones sit in the same account and share the nameserver pair
`fonzie.ns.cloudflare.com` / `jessica.ns.cloudflare.com`.

### Status of the `easymeta.org` migration

**Complete as of 2026-08-12.** The topology in
[#487](https://github.com/PetrCala/maive-ui/issues/487) is live:

- `easymeta.org` serves the app through Cloudflare; `www.easymeta.org`
  301-redirects to the apex via `ui-origin-proxy` (#596), path and query
  preserved;
- `spuriousprecision.com` and `www` 301-redirect there, path and query
  preserved;
- `maive.eu` and `www.maive.eu` 301-redirect there too, path and query
  preserved, since #571 (they served the app until then; see
  [Redirecting `maive.eu`](#redirecting-maiveeu));
- `api.maive.eu` unchanged.

Verified from the edge rather than through a resolver cache: HTTP/2 `200` on
both canonical hostnames, `HEAD` `200` (the `405` the GoDaddy forwarder
returned is gone), `cf-ray` present, `/api/runtime-config` exposing the R
backend URL, and a real `POST /run-model` returning an effect estimate and a
funnel plot. `http://spuriousprecision.com/` reaches the app in two hops with
no loop.

The delegation caused a ~30 minute outage on the way; see "Incident" below.

What was done, in order:

- zone created, empty, with Cloudflare's DNS scan deliberately skipped so the
  GoDaddy forwarding A records were never imported;
- proxied apex and `www` CNAMEs at the UI Function URL;
- ACM validation CNAME and `_dmarc` TXT carried over by hand from the GoDaddy
  zone (see the pre-migration table below for why this was not optional);
- `easymeta.org/*` and `www.easymeta.org/*` routed to `ui-origin-proxy`;
- its own rate-limit rule, mirroring the other two zones;
- Always Use HTTPS on, matching the other two zones;
- nameservers flipped at the registrar;
- **then**, only after the canonical hostnames were confirmed serving and
  resolver caches had expired the old GoDaddy records, the
  `spuriousprecision.com` redirect and the removal of its Worker routes.

That last ordering is not cosmetic. While stale caches still pointed
`easymeta.org` at the GoDaddy forwarder, the forwarder answered with a 301 to
`spuriousprecision.com`. Had the redirect been deployed then, those clients
would have bounced between the two hostnames in an infinite loop rather than
merely seeing a stale page. Wait for caches before pointing the old domain at
the new one.

See [Migrating `easymeta.org`](#migrating-easymetaorg) for the runbook and the
recorded pre-change state.

### API token scope

`deploy-worker.sh` and everything else here authenticate with a single scoped
token (`$CLOUDFLARE_API_TOKEN` or `~/.config/cloudflare/maive_token`). Its
actual scope, probed 2026-08-11, is narrower than "the account":

The token is the user token `dns-automation`, owned by the `cala.p@seznam.cz`
login. Its permissions are:

| Scope | Group | Level |
|---|---|---|
| Account | Workers Scripts | Edit |
| Zone | Zone | Read |
| Zone | DNS | Edit |
| Zone | Workers Routes | Edit |
| Zone | Zone WAF | Edit (this is what covers rate-limit rules) |

Account resources: both `Cala.p@seznam.cz's Account` and
`T.havranek@gmail.com's Account`. Zone resources: **all zones from
T.havranek@gmail.com's Account**.

Two things it deliberately cannot do, both worked around rather than granted:

- **Create a zone** (`com.cloudflare.api.account.zone.create`). Add sites in
  the dashboard instead; it is a broader grant than anything else here needs.
- **Edit zone settings** (Always Use HTTPS, SSL mode, and the certificate-pack
  API). Do those in the dashboard too.

Until 2026-08-12 the zone resource was `Specific zone: maive.eu`, which is why
`spuriousprecision.com` was never documented: the token simply could not read
it. If a call fails with a bare `Authentication error` code 10000, suspect
resource scoping rather than a bad token. A zone created *after* a
zone-scoped token is issued is not covered by it, which is the reason for the
account-wide setting.

## Workers

| Script | Source | Routes |
|---|---|---|
| `ui-origin-proxy` | [`workers/ui-origin-proxy.js`](workers/ui-origin-proxy.js) | `maive.eu/*`, `www.maive.eu/*`, `easymeta.org/*`, `www.easymeta.org/*` |
| `api-origin-proxy` | [`workers/api-origin-proxy.js`](workers/api-origin-proxy.js) | `api.maive.eu/*` |

The account contains exactly these two Worker scripts. `ui-origin-proxy`
first checks the hostname against a fixed list of retired UI hostnames
(`maive.eu`, `www.maive.eu`) and answers those with a 301 to `easymeta.org`,
path and query preserved (#571). Every other host it receives is rewritten to
the fixed origin, so adding a serving hostname is purely a matter of adding a
route, and retiring one is a matter of adding it to `REDIRECT_HOSTS` and
redeploying. The redirect logic has a node test:
`npm test --prefix infra/cloudflare` (nothing to install).

`api-origin-proxy` path-routes between the two Lambda origins and whitelists
only the documented `/v1` endpoints (everything else 404s, keeping the legacy
`/run-model`, `/echo`, `/ping` routes off the public hostname). See
[`docs/PUBLIC_API_DESIGN.md`](../../docs/PUBLIC_API_DESIGN.md) §5.

It also passes three discovery paths through to the UI origin unchanged
(#555): `/openapi.yaml` (the spec, so `api.maive.eu/openapi.yaml` serves the
contract), `/llms.txt` and `/agent.md`. The UI serves the same three at
`easymeta.org`, which is where they resolve to the moment the app is deployed;
the API-host aliases need the worker redeployed
(`bash infra/cloudflare/deploy-worker.sh api-origin-proxy`) and 404 until it is.

Origins (both public; the R URL is already exposed to browsers via
`/api/runtime-config`):

- R backend: `5jvqw3f3wnogn24sb3tfpg2wqy0htdys.lambda-url.eu-central-1.on.aws`
- UI: `zekrvvwo2u3fcbmvzlkozy56du0jqwdu.lambda-url.eu-central-1.on.aws`

If a Function URL is ever recreated, these hostnames change and both the Worker
sources and the DNS records below must be updated.

### Deploying a worker

```bash
# token needs Account:Workers Scripts:Edit on the account above
bash infra/cloudflare/deploy-worker.sh api-origin-proxy
```

### Redirecting `maive.eu`

`easymeta.org` is the canonical address, and until #571 `maive.eu` and
`www.maive.eu` served the app byte for byte alongside it. They now 301 to
`easymeta.org` with path and query preserved, exactly what
`spuriousprecision.com` does:

```text
https://maive.eu/api-docs?x=1      ->  301  https://easymeta.org/api-docs?x=1
https://www.maive.eu/upload        ->  301  https://easymeta.org/upload
https://api.maive.eu/v1/health     ->  200  (unchanged)
```

The redirect is implemented **in `ui-origin-proxy`**, not as a Redirect Rule,
for two reasons: the worker is deployable from this repo with
`deploy-worker.sh`, whereas the API token cannot write redirect rulesets (the
`spuriousprecision.com` rule had to be clicked together in the dashboard),
and the worker matches hostnames exactly, so `api.maive.eu` cannot be caught
by accident. The `maive.eu/*` and `www.maive.eu/*` Worker routes therefore
**stay**: they are what runs the redirect. The DNS records stay proxied for
the same reason as on `spuriousprecision.com`.

**`api.maive.eu` must keep serving the API.** Every published example
(`agent.md`, `/api-docs`, `openapi.yaml`) points at
`https://api.maive.eu/v1/...`. It has its own route to `api-origin-proxy`,
and the redirect list in `ui-origin-proxy` is an exact-match set of the apex
and `www` only. Do not replace it with a zone-wide `*maive.eu` rule.

To deploy the redirect:

1. `npm test --prefix infra/cloudflare` (redirect logic, runs in node).
2. `bash infra/cloudflare/deploy-worker.sh ui-origin-proxy`.
3. Verify all four cases from the edge:

   ```bash
   curl -sI 'https://maive.eu/api-docs?x=1' | grep -i '^HTTP\|^location'
   curl -sI 'https://www.maive.eu/upload'   | grep -i '^HTTP\|^location'
   curl -sI 'https://api.maive.eu/v1/health' | head -1   # 200, not 301
   curl -sI 'https://easymeta.org/'          | head -1   # 200
   ```

If you would rather have the redirect at the rules layer (it runs before the
Worker, so both can coexist), the equivalent Redirect Rule on the `maive.eu`
zone is: match expression
`(http.host eq "maive.eu") or (http.host eq "www.maive.eu")`, dynamic target
`concat("https://easymeta.org", http.request.uri.path)`, status 301, query
string preserved. Do **not** copy the `spuriousprecision.com` wildcard
(`https://*spuriousprecision.com/*`): on this zone the leading `*` would
match `api.maive.eu` and take the API down.

The app also emits `<link rel="canonical">` on every page, pointing at
`https://easymeta.org` plus the path (without query), so a crawler that
reaches the app through the Function URL origin or any other host still
attributes the page to the canonical domain.

## DNS

### Zone `maive.eu`

| Record | Type | Content | Proxied |
|---|---|---|---|
| `maive.eu` | CNAME | UI Function URL host | yes |
| `www` | CNAME | UI Function URL host | yes |
| `api` | CNAME | UI Function URL host | yes |
| `*` | CNAME | UI Function URL host | yes |
| `_64ed45c95a46a88d8e5774f42f69b303` | CNAME | `…xlfgrmvvlj.acm-validations.aws` | no |

The record **content for `api` is a placeholder**: the Worker route intercepts
the request and picks the origin per path, so the CNAME target is never used.
It exists only so the hostname resolves through Cloudflare without depending on
the `*` wildcard. The `_64ed…` record is a leftover ACM validation record from
the retired ALB era; harmless.

The apex and `www` records are likewise only there so the hostnames reach
Cloudflare at all: `ui-origin-proxy` answers them with a 301 to `easymeta.org`
(#571) and never contacts the origin for them.

Note the wildcard means *any* subdomain resolves through Cloudflare. Subdomains
with no Worker route (e.g. `foo.maive.eu`) proxy straight to the UI Function
URL, which rejects the foreign Host, so they hang. Pre-existing; harmless, but
surprising if you hit it.

### Zone `spuriousprecision.com`

Inventoried 2026-08-12, once the token could read it. It mirrors `maive.eu`
almost exactly:

| Record | Type | Content | Proxied |
|---|---|---|---|
| `spuriousprecision.com` | CNAME | UI Function URL host | yes |
| `www` | CNAME | UI Function URL host | yes |
| `*` | CNAME | UI Function URL host | yes |
| `_144a1a6b…` | CNAME | `…xlfgrmvvlj.acm-validations.aws` | no |

**This zone no longer serves the app. It redirects.** Its two
`ui-origin-proxy` Worker routes were deleted on 2026-08-12. The DNS records
above stay proxied, because a Redirect Rule only runs on traffic that reaches
Cloudflare at all.

Redirect Rule, `http_request_dynamic_redirect` phase, ruleset
`62d147fb70c64cc287ddccd75e1eea2f`:

| | |
|---|---|
| Match | wildcard `https://*spuriousprecision.com/*` |
| Target | `https://easymeta.org/${2}` |
| Status | 301 |
| Query string | preserved |

The leading `*` covers the apex, `www`, and anything the wildcard DNS record
catches, so no subdomain is left proxying to an origin that would reject it.
`${2}` is the path capture; `${1}` is the subdomain part and is deliberately
discarded.

Deploying this rule raises a dashboard warning that the zone "may not be
proxying traffic". It is a false positive here: apex, `www` and `*` are all
proxied. Choose *Ignore and deploy rule anyway*, and do **not** accept the
offer to create a new proxied DNS record.

Redirect Rules run **before** Workers in Cloudflare's request pipeline, so the
rule takes effect whether or not the Worker routes still exist. Removing them
was cleanup, not a prerequisite.

The zone keeps its own rate-limit rule. Same leftover ACM validation record and
same stale `ns.wedos.*` apex NS records as `maive.eu`; both are inert.

The API token cannot read or write this ruleset (`request is not authorized` on
both `GET` and `POST`), so the rule was created in the dashboard. The exact
permission group was not established; if you want this automatable, that is the
thing to find out.

### Zone `easymeta.org`

| Record | Type | Content | Proxied |
|---|---|---|---|
| `easymeta.org` | CNAME | UI Function URL host | yes |
| `www` | CNAME | UI Function URL host | yes |
| `_da5c38ca…` | CNAME | `…xlfgrmvvlj.acm-validations.aws` | no |
| `_dmarc` | TXT | `v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=…` | no |

**No wildcard, deliberately.** The other two zones have one, and it is the
reason an unrouted subdomain there hangs instead of failing cleanly. There is
no need to repeat that here.

The last two records were **carried over from GoDaddy** at the flip rather than
created here. Cloudflare's DNS scan was skipped at zone creation, so nothing
was imported automatically and each record had to be re-added deliberately.
Copying the ACM validation record matters: without it the certificate stops
validating and fails silently at renewal, months later. Both other zones carry
their own equivalent, so this is the house pattern.

Deliberately **not** carried over: the two forwarding `A` records (that is the
behaviour being replaced), the GoDaddy `NS`/`SOA` records, and
`_domainconnect` (GoDaddy-specific, inert once the domain is delegated away).

### `easymeta.org` (GoDaddy, pre-migration)

Read out of the GoDaddy DNS panel on 2026-08-12, immediately before the flip,
so it can be restored. All ten records:

| Name | Type | Content | TTL |
|---|---|---|---|
| `@` | A | `15.197.225.128` | 1h |
| `@` | A | `3.33.251.168` | 1h |
| `www` | A | `15.197.225.128` | 1h |
| `www` | A | `3.33.251.168` | 1h |
| `@` | NS | `ns01.domaincontrol.com.` | 1h |
| `@` | NS | `ns02.domaincontrol.com.` | 1h |
| `@` | SOA | `ns01.domaincontrol.com. dns.jomax.net. 2026071500 28800 7200 604800 600` | 1h |
| `_da5c38cad52303857d09dd735c695589` | CNAME | `_7dcc5b282b0acf41393327a2b7050f0c.xlfgrmvvlj.acm-validations.aws.` | 600s |
| `_domainconnect` | CNAME | `_domainconnect.gd.domaincontrol.com.` | 1h |
| `_dmarc` | TXT | `v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:dmarc_rua@onsecureserver.net;` | 1h |

Registrar and domain state:

| | |
|---|---|
| Registrar | GoDaddy.com, LLC, under T. Havranek's account, matching the Cloudflare account. Reachable by delegate access; the `cala.p@seznam.cz` account holds no domains at all |
| Registry expiry | 2026-08-30, **auto-renew on**, EUR 21.99/yr |
| Registrar locks | `clientUpdateProhibited`, `clientTransferProhibited`, `clientDeleteProhibited`, `clientRenewProhibited` |
| DNSSEC | **not enabled** (no `DS` at any of three public resolvers), so a nameserver move is safe |
| Forwarding | 301 to `https://www.spuriousprecision.com`, on both `http` and `https`, apex and `www` |

> [!WARNING]
> An earlier revision of this table said "AAAA / MX / TXT / CAA: none". That was
> wrong, and it was derived from probing the domain from outside rather than
> reading the zone. The `_dmarc` TXT and the ACM validation CNAME were both
> missed, because an external probe only finds the names it thinks to ask for.
> **Read the registrar's own zone listing before migrating a domain.**

`clientUpdateProhibited` is part of GoDaddy's standard domain lock. In the event
it did **not** have to be lifted: the nameserver form in GoDaddy's own UI is
unaffected by it, and delegate access was sufficient to make the change.

The forwarder answers `HEAD` with **405 Method Not Allowed** and an empty body,
and answers `GET` with a 68-byte
`<a href="https://www.spuriousprecision.com">Moved Permanently</a>.`

## Rate limiting

Free plan means **one** rate-limiting rule per zone, with the window locked to
10s. Rules are per-zone, so a new serving zone needs its own rule rather than
being added to an existing expression.

### Zone `maive.eu`

- Ruleset: `http_ratelimit` phase, `249833cdb85e4b6ebb17757de27bc98a`
- Rule: `ba0f0b4af0644677bbff97e336279f4f`
- Expression: `(http.host eq "maive.eu" or http.host eq "www.maive.eu" or http.host eq "api.maive.eu")`
- Action: `block`, 100 requests / 10s per `(ip.src, cf.colo.id)`, mitigation 10s

Because it is one shared rule, UI and API traffic count toward the same per-IP
budget. This is a speed bump, not the main defense: the real cost control is the
R Lambda's reserved concurrency (`lambda_r_backend_reserved_concurrency`, in
Terraform), per `PUBLIC_API_DESIGN.md` D2.

### Zone `spuriousprecision.com`

- Ruleset `7f1cd1cb9a184c30b04a345b64b7bedc`, rule `07341b176aa84bb1a30755d0adde2d01`
- Expression: `(http.host eq "spuriousprecision.com" or http.host eq "www.spuriousprecision.com")`
- Same shape: `block`, 100 requests / 10s per `(ip.src, cf.colo.id)`

### Zone `easymeta.org`

- Ruleset `22e8bfe243e44a8fba4681ae089c784d`, rule `536d815293d1482b8beb2b6b66dfe39f`
- Expression: `(http.host eq "easymeta.org" or http.host eq "www.easymeta.org") and not starts_with(http.request.uri.path, "/_next/static/")`
- Action: `block`, 200 requests / 10s per `(ip.src, cf.colo.id)`, mitigation 10s

Static assets are exempt because a first page load pulls 9 to 16 cached JS
chunks. Counting them let five or six people on one shared IP (conference
Wi-Fi) trip the old 100-request limit together, and they cost nothing to
serve. The Free plan accepts the `starts_with` filter. For the Sep 2026
conference the threshold was 500 for the week.

Added before the zone was delegated, on purpose. A serving hostname without a
rate-limit rule is the cheap unmetered path to the same Lambdas and defeats the
rules on the other two zones.

## Browser Integrity Check (Configuration Rules)

Cloudflare's Browser Integrity Check (BIC) 403s some non-browser clients at
the edge with error code **1010**, before the request reaches a Worker. On
this account it refuses Python's standard-library client
(`User-Agent: Python-urllib/3.x`), while `python-httpx`, `Go-http-client`,
`node-fetch`, `curl`, and an empty User-Agent all pass (#571). That matters
here because `agent.md` invites AI agents to call the API, and `urllib` is the
client an agent reaches for first; it was refused on `api.maive.eu` **and** on
the discovery files at `easymeta.org`, so such an agent could not even read
the instructions telling it how to call us.

Reproduce (a 403 with `error code: 1010` in the body is BIC):

```bash
for u in https://api.maive.eu/v1/health https://easymeta.org/agent.md https://easymeta.org/openapi.yaml; do
  printf '%s  ' "$u"; curl -s -o /dev/null -w '%{http_code}\n' -A 'Python-urllib/3.11' "$u"
done
```

The fix is a **Configuration Rule** per zone turning BIC off for the API
hostname and the discovery paths only, leaving it on for the app itself. The
token cannot edit zone settings or rulesets (see "API token scope"), so both
rules are created in the dashboard: zone, *Rules*, *Overview*, *Create rule*,
*Configuration Rule*. Free plan allows 10 per zone.

| Zone | Rule name | Custom filter expression | Setting |
|---|---|---|---|
| `maive.eu` | `bic-off-api` | `(http.host eq "api.maive.eu")` | Browser Integrity Check: **Off** |
| `easymeta.org` | `bic-off-discovery` | `(http.request.uri.path in {"/agent.md" "/llms.txt" "/openapi.yaml"})` | Browser Integrity Check: **Off** |

Notes:

- Configuration Rules are per zone, which is why it is two rules: the API
  hostname lives in the `maive.eu` zone, the discovery files in
  `easymeta.org`. The `maive.eu` rule is host-scoped, so `maive.eu` and `www`
  (which only redirect anyway) keep BIC.
- The `easymeta.org` rule is path-scoped, so every page of the app keeps
  BIC; only the three machine-readable files open up. `/llms.txt` is included
  because it is the third discovery file the app serves and the same clients
  fetch it.
- The same three paths on `api.maive.eu` are covered by the host rule.
- BIC is the only thing switched off. The rate-limit rules above and the WAF
  managed rules stay as they are.

After deploying, re-run the loop above: all three must return `200`. Then
confirm a browser is still challenged as before with
`curl -s -o /dev/null -w '%{http_code}\n' -A 'Python-urllib/3.11' https://easymeta.org/`,
which should still be `403` (the app itself is not opened up).

## Migrating `easymeta.org`

The target topology, per
[#487](https://github.com/PetrCala/maive-ui/issues/487):

- `easymeta.org` serves the app through Cloudflare; `www.easymeta.org`
  301-redirects to the apex via `ui-origin-proxy` (#596).
- `spuriousprecision.com` + `www` 301-redirect to `easymeta.org`.
- `maive.eu` + `www` also 301-redirect to `easymeta.org`, via
  `ui-origin-proxy` (#571). An earlier revision of this runbook kept
  `maive.eu` serving the app as a "fallback front door" and said not to
  redirect it; that was reversed once `easymeta.org` had proven itself, so
  that the app has exactly one address. The zone itself stays: it is the
  infrastructure zone that hosts the API hostname.
- `api.maive.eu` is untouched and must stay so.

Steps, in this order, because only step 5 is hard to reverse:

1. Re-scope the API token. Its **Zone Resources** must become *All zones from
   an account* rather than the single `maive.eu` zone, and it needs **Zone :
   DNS : Edit**, **Zone : Workers Routes : Edit**, **Zone : Zone WAF : Edit**
   (rate-limit rules) and **Zone : Zone : Read**, alongside the existing
   **Account : Workers Scripts : Edit**. A zone created later is not covered by
   a token scoped to specific zones, which is why the account-wide resource
   selection matters.
2. Add `easymeta.org` **in the dashboard** (Add a site), not via the API. Zone
   creation needs `com.cloudflare.api.account.zone.create`, a broader grant
   than anything else here needs, and clicking Add a site avoids it entirely.
   Pending zones do not affect live DNS, so this and everything through step 4
   is reversible by deleting the zone.
   **Delete whatever Cloudflare's DNS scan imports.** It will pick up the
   GoDaddy forwarding A records (`3.33.251.168`, `15.197.225.128`); left in
   place, the zone would proxy to the old forwarder after delegation.
3. Add proxied `CNAME` records for the apex and `www` pointing at the UI
   Function URL host, add `easymeta.org/*` and `www.easymeta.org/*` routes to
   `ui-origin-proxy`, add the zone's rate-limit rule, and enable Always Use
   HTTPS.
4. **Confirm the zone is actually provisioned before going near the
   registrar.** This step was skipped on 2026-08-12 and caused an outage; see
   "Incident" below. Check all three:

   ```bash
   # status must NOT be "initializing", and modified_on must differ from created_on
   cf GET "/zones/$ZONE" | python3 -c "import json,sys; r=json.load(sys.stdin)['result']; print(r['status'], r['created_on'], r['modified_on'])"

   # the assigned nameservers must actually answer for the zone (NOERROR, not REFUSED)
   dig easymeta.org SOA @fonzie.ns.cloudflare.com | grep status:
   ```

   A zone can hold DNS records, Worker routes and rate-limit rules over the API
   while never having been loaded onto Cloudflare's DNS edge. In that state its
   own nameservers answer `REFUSED`. Delegating to them takes the domain down.
   If the dashboard redirects the zone to `/select-plan`, onboarding is
   incomplete and the zone is in exactly this state.

5. Verifying the *config* before delegating **does not work**, and the reason is
   structural rather than a config error. Cloudflare does not serve a zone at the
   edge until it is `active`, and a zone only becomes active once it sees the
   nameserver delegation. Pre-delegation,
   `curl --resolve easymeta.org:443:<cf-ip> https://easymeta.org/` fails the
   TLS handshake, because Universal SSL is not issued for a pending zone, and
   the same request on port 80 returns **409**, which is byte-for-byte what
   Cloudflare returns for a domain it has never heard of. Measured 2026-08-12,
   with two controls: `maive.eu` through the identical `--resolve` technique
   returns `200`, and an invented domain through the same edge IP returns the
   same `409`. So the 409 says "zone not active", not "config broken", and
   there is no pre-flight that distinguishes a correct config from a broken one.

   What can be checked instead is config equivalence against the two zones
   known to work: same origin, same Worker script, same route shape, same
   rate-limit shape. That is an argument, not a test. Weigh it against the
   rollback cost before flipping.

   Note the distinction from step 4: whether the *configuration* is correct
   cannot be tested in advance, but whether the *zone exists on the edge* can
   be, and that is the failure that actually bit.
6. Copy across every record the registrar's zone holds that is not being
   deliberately replaced. Read them from the registrar's own DNS panel, not by
   probing the domain from outside; an external probe only finds the names you
   already thought to ask for. For this domain that meant an ACM validation
   `CNAME` and a `_dmarc` `TXT`, both of which an external probe missed.
7. Flip the nameservers at GoDaddy to `fonzie.ns.cloudflare.com` and
   `jessica.ns.cloudflare.com`, then poll until the zone reports `active`.
   DNSSEC is off, so no extra step is needed, but re-check that before
   flipping. Propagation is not instant.

   **This needs the GoDaddy account that actually holds the domain**, which is
   not the `cala.p@seznam.cz` one; see the table above. In the event,
   `clientUpdateProhibited` did not block the change and delegate access was
   sufficient.
8. Universal SSL is only ordered once the zone is `active`. Expect a gap where
   the hostname resolves to Cloudflare but fails the TLS handshake. On
   2026-08-12 that gap was about two minutes (active 08:45:43, certificate
   serving 08:47:56), but it is not guaranteed to be short.

   Separately, the registrar's old `A` records stay in resolver caches for
   their TTL (1 hour here). During that window some clients get Cloudflare and
   some get the registrar's parking page, so testing from one machine is
   misleading. Pin to the edge to test the real path:

   ```bash
   CFIP=$(dig +short easymeta.org A @fonzie.ns.cloudflare.com | head -1)
   curl -sS -o /dev/null --resolve "easymeta.org:443:$CFIP" \
     -w "%{http_code} %{http_version}\n" https://easymeta.org/
   ```

### Incident, 2026-08-12

Delegating to a zone that was never provisioned took `easymeta.org` down for
roughly 30 minutes.

The zone was created in the dashboard on 2026-08-12 at 07:28, but the add-site
flow was never completed past the plan-selection step. It sat at status
`initializing` with `activated_on: null` and `modified_on` equal to
`created_on`. API writes for DNS records, Worker routes and the rate-limit rule
all succeeded against it, which made it look configured. It was not on the DNS
edge: `fonzie`/`jessica` answered `REFUSED` for the zone.

The nameservers were flipped at 08:09 and the registry picked them up at 08:14,
pointing the domain at nameservers that disowned it. Public resolvers returned
`SERVFAIL`; clients with cached records got the registrar's parking page,
because the GoDaddy forwarding stopped the moment DNS authority moved.

Recovery was to finish the onboarding: select the Free plan, confirm the DNS
records, click through to activation. Status went `initializing` to `pending`
to `active` at 08:45:43, and Universal SSL issued at 08:47:56.

Two things would have caught this before the flip, and both are now step 4:
the zone status, and whether the assigned nameservers actually answer for the
zone. The status was recorded in this file as `initializing` beforehand and
read as ordinary pending state; the dashboard's repeated redirect to
`/select-plan` was the same signal and was read as a UI quirk.

   **Expect a window where HTTPS is broken.** Universal SSL is only ordered
   once the zone goes active, so between activation and certificate issuance
   `https://easymeta.org` will fail to handshake. Today the domain works, so
   this is a real if short regression, and it is the main argument for doing
   the flip at a quiet hour rather than mid-week daytime.
9. Only once `easymeta.org` is confirmed serving **and public resolver caches
   have expired the registrar's old records**, switch `spuriousprecision.com`
   to a 301 redirect (Single Redirects, `http_request_dynamic_redirect` phase)
   and drop its `ui-origin-proxy` routes.

   Both conditions matter, and the second is easy to miss. While stale caches
   still resolve `easymeta.org` to the old forwarder, the forwarder 301s to
   `spuriousprecision.com`; adding a redirect the other way closes the circle
   and those clients loop forever. Wait it out, and check with several
   resolvers rather than one, since anycast resolver nodes cache
   independently and a single clean sample proves nothing:

   ```bash
   for r in 8.8.8.8 1.1.1.1 9.9.9.9 208.67.222.222; do
     for h in easymeta.org www.easymeta.org; do
       echo "$r $h $(dig +short "$h" A @$r | tr '\n' ' ')"
     done
   done
   ```
10. Re-verify all hostnames end to end, including that `api.maive.eu` is
    unaffected, and run a real analysis on the new domain rather than only
    checking for a homepage `200`.
11. Once the canonical domain has run without incident for a while, retire
    the old UI hostnames: add them to `REDIRECT_HOSTS` in `ui-origin-proxy`
    and redeploy (done for `maive.eu` in #571; see
    [Redirecting `maive.eu`](#redirecting-maiveeu)).

## Rollback

- **API hostname:** delete the `api.maive.eu/*` Worker route. `api.maive.eu`
  reverts to hanging (via the wildcard); the UI is unaffected.
- **UI:** the `easymeta.org/*` and `www.easymeta.org/*` routes are
  load-bearing; do not delete them without a plan. The `maive.eu/*` and
  `www.maive.eu/*` routes run the redirect: deleting them makes those
  hostnames hang (proxied CNAME, foreign `Host`) rather than redirect.
- **`maive.eu` redirect:** remove the two hostnames from `REDIRECT_HOSTS` in
  `workers/ui-origin-proxy.js` and redeploy; the routes and DNS records were
  never changed, so `maive.eu` goes back to serving the app.
- **`easymeta.org` migration, before the nameserver flip:** delete the
  Cloudflare zone. Nothing public changed.
- **`easymeta.org` migration, after the nameserver flip:** set the nameservers
  at GoDaddy back to `ns01.domaincontrol.com` / `ns02.domaincontrol.com`. The
  GoDaddy zone still holds all ten original records, including the forwarding,
  so the previous behaviour returns after propagation. **Delete the
  `spuriousprecision.com` redirect rule first**, or the restored forwarding
  (`easymeta.org` to `spuriousprecision.com`) plus the redirect
  (`spuriousprecision.com` to `easymeta.org`) form a loop.
- **`spuriousprecision.com` redirect:** delete the redirect rule from ruleset
  `62d147fb70c64cc287ddccd75e1eea2f` and recreate its two `ui-origin-proxy`
  routes (`spuriousprecision.com/*`, `www.spuriousprecision.com/*`). The DNS
  records were never changed, so that alone restores it to serving the app.
