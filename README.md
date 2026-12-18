# AdESify Sample Applications

Reference applications demonstrating how to integrate the stateless **AdESify PAdES Engine (`adesify-pades`)** alongside **`adesify-mock-pki`** for PDF digital signing, long-term validation (`PAdES-B-T` / `PAdES-B-LT` / `PAdES-B-LTA`), 21 CFR Part 11 signature appearances, Certificate of Completion (CoC) generation, and cryptographic verification.

**Documentation & Container Images:**
- **AdESify Documentation:** [https://adesify.com/docs/](https://adesify.com/docs/) ([API Reference](https://adesify.com/docs/api-reference.html) · [Deployment Guide](https://adesify.com/docs/deployment.html) · [Dev & Testing Guide](https://adesify.com/docs/dev-testing.html) · [Playground & Demo Portal Guide](https://adesify.com/docs/api-playground-demo-portal.html))
- **AdESify PAdES Engine Docker Image:** `ghcr.io/adesify-dev/adesify-pades:latest`
- **AdESify Mock PKI Docker Image:** `ghcr.io/adesify-dev/adesify-mock-pki:latest`

> **Disclaimer — Demo Use Only (Not for Production)**
> The sample applications in this repository (including `signing-portal` and `api-playground`) are provided strictly for **demonstration and evaluation purposes** to showcase AdESify PAdES integration patterns and are **not intended for production use**. They omit production security controls such as user authentication, access control, identity verification, HSM/KMS key management, and hardened storage.
>
> **21 CFR Part 11 Notice:** Full compliance with FDA **21 CFR Part 11** requires comprehensive technical, procedural, and organizational controls beyond a signature appearance (including system validation, unique user identification and re-authentication per signing event, access/authority checks, tamper-evident audit trails, record retention, and SOPs), which are **not** implemented in this demo portal. The CFR 21 Part 11 field in `signing-portal` only demonstrates how to compose the visual signature manifestation (signature image, signer name, date/time, and signing meaning/reason) with `adesify-pades`.

---

## Included Applications

| App | Directory | Stack | Port | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **API Playground** | [`api-playground/`](./api-playground/) | Next.js · React · TypeScript · Tailwind | `:3000` | Low-level developer showcase for inspecting OpenAPI 3.1 payloads, testing every `/v1/pades/*` endpoint (Prepare, Direct, Defer, Extend, Verify, CoC), negative cert testing (Revoked/Expired), and generating cURL / TS / Java / Python snippets. |
| **Demo Signing Portal** | [`signing-portal/`](./signing-portal/) | Svelte 5 · Vite · Go · SQLite · Docker | `:8090` | End-to-end document signing portal with multi-PDF envelopes (1–3 PDFs), optional source/destination PDF encryption, 1–4 Mock-PKI signers with parallel & sequential routing, drag-and-drop raw & composite **CFR 21 Part 11** fields, B-T signing, automatic B-LTA extension, and automatic sealed B-LTA Certificate of Completion. |

---

## 1. Architecture Overview

Both sample apps talk to `adesify-pades` (`:18080`) and `adesify-mock-pki` (`:18081`) over REST. `signing-portal` stores its own SQLite DB and PDFs locally under `signing-portal/data/` and exchanges PDFs with `adesify-pades` over HTTP `GET`/`PUT` (`PORTAL_PUBLIC_URL/internal/files/...`).

```text
+----------------------------------+     +---------------------------------------+
|   api-playground (:3000)         |     |   signing-portal (:8090, Docker)      |
|   Next.js / React / Tailwind     |     |   Svelte 5 + Go + SQLite              |
|   - OpenAPI 3.1 Payload Studio   |     |   - Multi-PDF (1–3) & Encryption      |
|   - Direct, Defer, Extend, CoC   |     |   - 1–4 Signers (Parallel/Sequential) |
|   - Live CodeGen & Diagnostics   |     |   - Raw + CFR 21 Part 11 Fields       |
+-----------------+----------------+     |   - B-T -> Auto B-LTA + Auto CoC      |
                  |                      +-------------------+-------------------+
                  +---------------------+--------------------+
                                        |
              +-------------------------+-------------------------+
              |                                                   |
              v                                                   v
+-----------------------------------+       +------------------------------------+
|   adesify-pades (:18080 -> :8080) |       | adesify-mock-pki (:18081 -> :8081) |
|  - /v1/pades/prepare              |       |  - Test PKCS#12 Keystores (.p12)   |
|  - /v1/pades/sign-direct          |<----->|    (signer1..4, Expired, Revoked)  |
|  - /v1/pades/sign-defer-init      |       |  - Dynamic AIA OCSP Responder      |
|  - /v1/pades/sign-defer-complete  |       |  - CRL Distribution Point          |
|  - /v1/pades/extend-direct               |       |  - RFC 3161 TSA Responder          |
|  - /v1/pades/extend-defer-init    |       |  - Remote HSM Digest Signer        |
|  - /v1/pades/extend-defer-complete|       |  - External Timestamp Endpoint     |
|  - /v1/pades/verify               |       +------------------------------------+
|  - /v1/pades/prepare-coc          |
+-----------------------------------+
```

---

## 2. Quick Start

### Prerequisite: Running `adesify-pades` & `adesify-mock-pki`
Both container images are published publicly on GitHub Container Registry (GHCR):

```bash
# Pull the official AdESify PAdES Engine & Mock PKI images
docker pull ghcr.io/adesify-dev/adesify-pades:latest
docker pull ghcr.io/adesify-dev/adesify-mock-pki:latest
```

Ensure `adesify-pades` is reachable on `http://localhost:18080` and `adesify-mock-pki` on `http://localhost:18081` (see the [Deployment Guide](https://adesify.com/docs/deployment.html) and [Dev & Testing Guide](https://adesify.com/docs/dev-testing.html), or start them via the root Compose file):

```bash
docker compose up -d
```

> **Important (`adesify-pades` configuration for `signing-portal`):**
> `signing-portal` serves and receives PDFs over HTTP at `http://host.docker.internal:8090/internal/files/...`. Because `host.docker.internal` resolves to a private/internal IP, **`adesify-pades` must be started with `ADESIFY_STORAGE_ALLOW_PRIVATE_IPS=true`** (otherwise `/v1/pades/prepare` will fail with `Access to private, loopback, or internal network addresses is forbidden: host.docker.internal`).
> If you update your `AdESify-Core` `.env` or `docker-compose.yml`, recreate the container:
> ```bash
> docker compose up -d --force-recreate adesify-pades
> ```

---

### Option A: Run the Demo Signing Portal (`signing-portal`)

`signing-portal` ships with its own multi-stage [Dockerfile](./signing-portal/Dockerfile) and standalone [docker-compose.yml](./signing-portal/docker-compose.yml) (no local Go or Node install required):

```bash
cd signing-portal
cp .env.example .env   # set ADESIFY_JWT_TOKEN (X-App-Key) and verify storage paths if needed
docker compose up -d --build
```

Open **[http://localhost:8090](http://localhost:8090)** in your browser. See [`signing-portal/README.md`](./signing-portal/README.md) for environment and volume overrides.

**Highlights:**
- **Dashboard & Envelope List**: Track Draft, In Progress (`B-T`), and Completed (`B-LTA` + CoC) envelopes; delete envelopes with cascading SQLite and disk cleanup.
- **Prepare Wizard**: Browse/upload up to 3 PDFs (with optional source password & destination encryption), select 1–4 Mock-PKI signers (`signer1`–`signer4`), assign parallel/sequential signing orders, and place all 6 raw field types (`SIGNATURE`, `TEXT`, `IMAGE`, `CHECKBOX`, `RADIO`, `DROPDOWN`) plus composite **21 CFR Part 11 Signature** fields.
- **Signing Room & Auto Finalization**: Eligible signers sign with the default TSA profile (`PAdES-B-T`); once the last signer completes, all signed PDFs are automatically extended to **`PAdES-B-LTA`** and a **Certificate of Completion (CoC)** is automatically generated, sealed, and extended to **`PAdES-B-LTA`**.

---

### Option B: Run the Developer API Playground (`api-playground`)

```bash
cd api-playground
cp ../.env.example .env.local
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 3. Showcased AdESify Endpoints

| Module | Endpoint | OpenAPI Schema | Key Features Demonstrated |
| :--- | :--- | :--- | :--- |
| **Telemetry & Entitlements** | `GET /v1/health`<br>`GET /v1/info` | `HealthResponse`<br>`EngineInfoData` | Live readiness probes, license quota vs. allowance tracking, and `adesify-mock-pki` status checks. |
| **1. Prepare Fields** | `POST /v1/pades/prepare` | `EnvelopeRequestDto` | Pre-allocating AcroForm widgets (`SIGNATURE`, `TEXT`, `IMAGE`, `CHECKBOX`, `RADIO`, `DROPDOWN`) via **PDF XY coordinates** or **Text Anchors**, plus optional `destination.security` encryption. |
| **2. Direct Signing** | `POST /v1/pades/sign-direct` | `SignPassRequestDto` | Server-side PKCS#12 (`.p12`) signing (`B-B` / `B-T`), composite CFR 21 Part 11 appearances, dynamic placeholders (`{{cert:cn}}`, `{{date:...}}`), and negative testing with **Revoked** & **Expired** certificates. |
| **3. Deferred Signing** | `POST /v1/pades/sign-defer-init`<br>`POST /v1/pades/sign-defer-complete` | `DeferInitRequestDto`<br>`DeferCompleteRequestDto` | 2-phase remote HSM / CSC signing: reserve byte-range & compute SHA-256 digest → sign digest externally via `adesify-mock-pki` → inject signature & RFC 3161 timestamp. |
| **4. Extend (LTV)** | `POST /v1/pades/extend-direct`<br>`POST /v1/pades/extend-defer-init`<br>`POST /v1/pades/extend-defer-complete` | `ExtendRequestDto`<br>`ExtendDeferInitRequestDto`<br>`ExtendDeferCompleteRequestDto` | Upgrading `B-T` signatures to `B-LT` or `B-LTA` by embedding OCSP/CRL into the PDF **DSS** dictionary and appending a `DocTimeStamp` — either directly or via 2-phase deferred extend with an external RFC 3161 TSA (`adesify-mock-pki` `/api/mock-timestamp`). |
| **5. Verify & Inspect** | `POST /v1/pades/verify` | `VerifyRequestDto` | Cryptographic verification of byte-range integrity, X.509 trust chain, LTV status, and visual overlay of `diagnostics.fields[]` coordinates. |
| **6. Audit CoC PDF** | `POST /v1/pades/prepare-coc` | `GenerateCocRequestDto` | Rendering a standardized **Certificate of Completion (CoC)** audit trail PDF with participants, document SHA-256 hashes, and chronological events — ready to be sealed and extended to `PAdES-B-LTA`. |
