# AdESify Demo Signing Portal (Svelte 5 + Go + SQLite)

A self-contained, Dockerized document signing portal powered by **`adesify-pades`** and **`adesify-mock-pki`**.

> **Disclaimer — Demo Use Only (Not for Production)**
> This portal is intended strictly for **demonstration purposes** to illustrate AdESify PAdES signing workflows and is **not meant for production use** (it has no authentication, authorization, email/identity verification, or production key management).
>
> **21 CFR Part 11 Notice:** Achieving full FDA **21 CFR Part 11** compliance requires far more than rendering a signature appearance—such as validated systems, unique user credentials and re-authentication for each signing execution, authority/device checks, tamper-evident audit trails, record retention policies, and organizational SOPs—which are **not** implemented in this demo portal. The CFR 21 Part 11 field here only demonstrates how to build a compliant-style visual signature appearance (image + signer name + timestamp + signing meaning/reason) using `adesify-pades`.

## Key Capabilities

- **Standalone Compose**: Runs only the `signing-portal` container on port **`8090`** and connects to your existing `adesify-pades` (`:18080`) and `adesify-mock-pki` (`:18081`) instances.
- **No-auth, no-email demo workflow** with persistent **SQLite** (`signing-portal/data/portal.db`) + versioned PDF storage under `signing-portal/data/envelopes/`.
- **1–3 PDF Documents per Envelope** with optional **Source Password** (for encrypted input PDFs) and **Destination Encryption** (`userPassword` / `ownerPassword` via `destination.security`).
- **1–4 Mock-PKI Signers** (`signer1`..`signer4`, ECDSA P-256 & RSA 2048) with **Parallel** (same order number) and **Sequential** (ascending order number) routing.
- **All 6 Raw AdESify Field Types + Composite CFR 21 Part 11 Signature**:
  - Raw: `SIGNATURE`, `TEXT`, `IMAGE`, `CHECKBOX`, `RADIO`, `DROPDOWN`
  - Composite: `CFR_PART_21_SIGNATURE` (drawn/uploaded signature graphic + `{{cert:cn}}`, `{{date:dd MMM yyyy HH:mm}}`, and `Reason: ...` aligned per `cfr_signature.csv`).
- **PAdES-B-T → PAdES-B-LTA + Auto CoC**:
  - Each signer signs with the configured default TSA profile (`test` in dev) to achieve **PAdES-B-T**.
  - When the final signer completes, all signed PDFs are automatically extended to **PAdES-B-LTA**, and a **Certificate of Completion (CoC)** is automatically generated (`/v1/pades/prepare-coc`), sealed (**B-T**), and extended to **PAdES-B-LTA**.
- **Dashboard, Cryptographic Verification (`/v1/pades/verify`), & Cascade Delete**: View all envelopes, verify any document or CoC, and delete envelopes cleanly from DB and disk.

---

## Quick Start (Standalone Docker Compose)

Ensure your `AdESify-Core` stack (`adesify-pades` on `:18080` and `adesify-mock-pki` on `:18081`) is running with **`ADESIFY_STORAGE_ALLOW_PRIVATE_IPS=true`** on `adesify-pades`.

> **Important (`ADESIFY_STORAGE_ALLOW_PRIVATE_IPS=true` required):**
> This portal transfers PDFs to/from `adesify-pades` via HTTP `GET`/`PUT` at `http://host.docker.internal:8090/internal/files/...`. If `ADESIFY_STORAGE_ALLOW_PRIVATE_IPS` is `false` (the default), `adesify-pades` will block `host.docker.internal` and **Prepare & Proceed to Signing** will fail. Set `ADESIFY_STORAGE_ALLOW_PRIVATE_IPS=true` in `AdESify-Core/.env` (or `docker-compose.yml`) and recreate `adesify-pades`:
> ```bash
> docker compose up -d --force-recreate adesify-pades
> ```

Then launch the signing portal from `signing-portal/`:

```bash
cd signing-portal
cp .env.example .env   # optional: customize paths or URLs
docker compose up -d --build
```

Then open **[http://localhost:8090](http://localhost:8090)** in your browser.

### Storage & Environment Overrides

All portal data (SQLite database `portal.db` and envelope PDFs) is stored locally under **`signing-portal/data/`** (mounted to `/app/data`). PDFs are transferred to and from `adesify-pades` via **HTTP `GET`/`PUT`** (`PORTAL_PUBLIC_URL/internal/files/...`), so no shared filesystem with `adesify-pades` is required.

- **Engine requirement**: Ensure `adesify-pades` is configured with `ADESIFY_STORAGE_ALLOW_PRIVATE_IPS=true` so it can reach `http://host.docker.internal:8090/internal/files/...`.
- **Mock-PKI certs**: [docker-compose.yml](./docker-compose.yml) mounts `ADESIFY_CERTS_HOST_PATH` (default `C:/Projects/AdESify-Workspace/AdESify-Core/adesify-mock-pki/storage/certs`) read-only at `/storage/certs` to load `signer1.p12`–`signer4.p12`.

Override any URL or path in `signing-portal/.env` (see [.env.example](./.env.example)).
