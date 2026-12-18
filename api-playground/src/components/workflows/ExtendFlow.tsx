"use client";

import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudCog,
  FileText,
  Hash,
  Lock,
  Send,
  ShieldCheck,
  Stamp,
} from "lucide-react";
import {
  DeferInitResponseDto,
  ExtendDeferCompleteRequestDto,
  ExtendDeferInitRequestDto,
  ExtendDigestAlgorithm,
  ExtendMode,
  ExtendRequestDto,
  ExtendTargetLevel,
  RevocationStrategy,
} from "@/lib/adesify-types";

const DIGEST_ALGORITHMS: ExtendDigestAlgorithm[] = [
  "SHA-256",
  "SHA-384",
  "SHA-512",
  "SHA3-256",
  "SHA3-384",
  "SHA3-512",
  "SHAKE128",
  "SHAKE256",
];

interface ExtendFlowProps {
  mode: ExtendMode;
  onChangeMode: (next: ExtendMode) => void;
  // Direct extend props
  payload: ExtendRequestDto;
  onChangePayload: (next: ExtendRequestDto) => void;
  onExecute: () => void;
  loading: boolean;
  // Deferred extend props
  deferInitPayload: ExtendDeferInitRequestDto;
  deferCompletePayload: ExtendDeferCompleteRequestDto;
  deferInitResult: DeferInitResponseDto | null;
  externalTsaToken: string | null;
  mockTsaProfile: string;
  onChangeMockTsaProfile: (profile: string) => void;
  onChangeDeferInitPayload: (next: ExtendDeferInitRequestDto) => void;
  onChangeDeferCompletePayload: (next: ExtendDeferCompleteRequestDto) => void;
  onRunDeferPhase1Init: () => void;
  onRunExternalTsa: () => void;
  onRunDeferPhase2Complete: () => void;
  deferLoadingStep: 1 | 2 | 3 | null;
  // Shared chaining & lock state
  sourcePath: string;
  initDestPath: string;
  destPath: string;
  isLocked: boolean;
}

export default function ExtendFlow({
  mode,
  onChangeMode,
  payload,
  onChangePayload,
  onExecute,
  loading,
  deferInitPayload,
  deferCompletePayload,
  deferInitResult,
  externalTsaToken,
  mockTsaProfile,
  onChangeMockTsaProfile,
  onChangeDeferInitPayload,
  onChangeDeferCompletePayload,
  onRunDeferPhase1Init,
  onRunExternalTsa,
  onRunDeferPhase2Complete,
  deferLoadingStep,
  sourcePath,
  initDestPath,
  destPath,
  isLocked,
}: ExtendFlowProps) {
  const initDoc = deferInitResult?.documentInitialized;
  const imprintDigest = initDoc?.payloadToSignBase64 || deferInitResult?.hash;
  const activeTsaToken =
    deferCompletePayload.tsaTokenBase64 || externalTsaToken || "";

  return (
    <div className="space-y-4">
      {isLocked ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Step 3 Extended &amp; Locked:</strong>{" "}
              {mode === "deferred"
                ? "DSS embedded and external RFC 3161 DocTimeStamp injected (PAdES-B-LTA)."
                : "LTV validation tokens (DSS) and archival timestamp appended."}
            </span>
          </div>
          <span className="font-mono text-[10px] font-medium uppercase text-amber-800">
            locked
          </span>
        </div>
      ) : (
        <div className="space-y-1 border-l-2 border-[#1D4ED8] pl-3 text-xs">
          <div className="font-semibold text-[#111318]">
            Step 3: Extend Signature Validation (LTV &amp; Archival)
          </div>
          <p className="leading-relaxed text-[#57534E]">
            Upgrades signatures to{" "}
            <strong className="font-medium text-[#111318]">PAdES-B-LT</strong> or{" "}
            <strong className="font-medium text-[#111318]">PAdES-B-LTA</strong> by
            embedding AIA OCSP/CRL data into the PDF Document Security Store (DSS),
            using either an engine-managed TSA or a 2-phase external TSA workflow.
          </p>
        </div>
      )}

      {/* Mode Switcher: Direct vs 2-Phase Deferred Extend */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-1.5 text-xs">
        <button
          type="button"
          disabled={isLocked || loading || deferLoadingStep !== null}
          onClick={() => onChangeMode("direct")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-medium transition disabled:opacity-50 ${
            mode === "direct"
              ? "bg-[#111318] text-white shadow-xs"
              : "text-[#57534E] hover:bg-white hover:text-[#111318]"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Direct Extend</span>
          <span className="hidden font-mono text-[10px] opacity-75 sm:inline">
            /extend
          </span>
        </button>

        <button
          type="button"
          disabled={isLocked || loading || deferLoadingStep !== null}
          onClick={() => onChangeMode("deferred")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-medium transition disabled:opacity-50 ${
            mode === "deferred"
              ? "bg-[#111318] text-white shadow-xs"
              : "text-[#57534E] hover:bg-white hover:text-[#111318]"
          }`}
        >
          <CloudCog className="h-3.5 w-3.5" />
          <span>2-Phase Deferred</span>
          <span className="hidden font-mono text-[10px] opacity-75 sm:inline">
            /extend-defer-*
          </span>
        </button>
      </div>

      {/* Chained File Paths */}
      <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
          <FileText className="h-3.5 w-3.5 text-[#57534E]" />
          Document Chaining
        </span>
        <div
          className={`grid grid-cols-1 gap-2 font-mono text-[11px] ${
            mode === "deferred" ? "sm:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">
              Source PDF (Step 2)
            </span>
            <span className="block truncate text-[#111318]">{sourcePath}</span>
          </div>
          {mode === "deferred" && (
            <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
              <span className="block font-sans text-[10px] text-[#8A847B]">
                Intermediate (Phase 1)
              </span>
              <span className="block truncate text-amber-700">{initDestPath}</span>
            </div>
          )}
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">
              Destination PDF (Step 3)
            </span>
            <span className="block truncate text-[#1D4ED8]">{destPath}</span>
          </div>
        </div>
      </div>

      {mode === "direct" ? (
        <>
          {/* Direct Extend Configuration Grid */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                Target LTV Level (
                <code className="font-mono text-[#111318]">targetLevel</code>)
              </label>
              <select
                disabled={isLocked}
                value={payload.targetLevel || "B-LTA"}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    targetLevel: e.target.value as ExtendTargetLevel,
                  })
                }
                className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
              >
                <option value="B-LT">B-LT (DSS OCSP + CRL)</option>
                <option value="B-LTA">B-LTA (DSS + Archive DocTimestamp)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                Revocation Strategy (
                <code className="font-mono text-[#111318]">revocationStrategy</code>)
              </label>
              <select
                disabled={isLocked}
                value={payload.revocationStrategy || "OCSP_CRL"}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    revocationStrategy: e.target.value as RevocationStrategy,
                  })
                }
                className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
              >
                <option value="OCSP_CRL">OCSP_CRL (Prefer OCSP, Fallback CRL)</option>
                <option value="OCSP_ONLY">OCSP_ONLY</option>
                <option value="CRL_ONLY">CRL_ONLY</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                TSA Profile (
                <code className="font-mono text-[#111318]">tsaProfile</code>)
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={payload.tsaProfile || "test"}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    tsaProfile: e.target.value,
                  })
                }
                className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                TSA Bearer Token (
                <code className="font-mono text-[#111318]">tsaBearerToken</code>,
                optional)
              </label>
              <input
                type="text"
                disabled={isLocked}
                placeholder="Optional OAuth2 Bearer token"
                value={payload.tsaBearerToken || ""}
                onChange={(e) =>
                  onChangePayload({
                    ...payload,
                    tsaBearerToken: e.target.value || undefined,
                  })
                }
                className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
              />
            </div>
          </div>

          {/* Appended PDF Structures */}
          <div className="grid grid-cols-1 gap-2.5 text-[11px] sm:grid-cols-2">
            <div className="rounded-xl border border-[#E6E3DC] bg-white p-3.5">
              <div className="flex items-center gap-1.5 font-mono font-semibold text-[#111318]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                /DSS (Document Security Store)
              </div>
              <p className="mt-1 leading-relaxed text-[#57534E]">
                Embeds <code className="font-mono text-[#111318]">/Certs</code>,{" "}
                <code className="font-mono text-[#111318]">/OCSPs</code>,{" "}
                <code className="font-mono text-[#111318]">/CRLs</code>, and{" "}
                <code className="font-mono text-[#111318]">/VRI</code> for long-term
                offline validation.
              </p>
            </div>
            <div className="rounded-xl border border-[#E6E3DC] bg-white p-3.5">
              <div className="flex items-center gap-1.5 font-mono font-semibold text-[#111318]">
                <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" />
                /ETSI.RFC3161 DocTimestamp
              </div>
              <p className="mt-1 leading-relaxed text-[#57534E]">
                In <code className="font-mono text-[#111318]">B-LTA</code> mode,
                appends an archival timestamp sealing the DSS dictionary.
              </p>
            </div>
          </div>

          {/* Execute Button */}
          <button
            onClick={onExecute}
            disabled={loading || isLocked}
            className="portal-btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium disabled:opacity-35"
          >
            <Send className="h-3.5 w-3.5" />
            {loading
              ? "Resolving AIA OCSP/CRL & Appending DSS..."
              : isLocked
                ? "Step 3 Completed (Locked)"
                : `POST /v1/pades/extend-direct — Upgrade to PAdES-${payload.targetLevel || "B-LTA"}`}
          </button>
        </>
      ) : (
        /* 2-Phase Deferred Extend (External / BYO RFC 3161 TSA) */
        <div className="space-y-3">
          {/* PHASE 1: EXTEND DEFER INIT */}
          <div
            className={`space-y-3 rounded-xl border p-4 text-xs transition ${
              deferInitResult
                ? "border-emerald-200 bg-emerald-50/40"
                : "border-[#E6E3DC] bg-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#111318] font-mono text-[10px] font-semibold text-white">
                  1
                </span>
                <span className="font-semibold text-[#111318]">
                  Phase 1: Embed DSS &amp; Reserve DocTimeStamp Placeholder
                </span>
              </div>
              {deferInitResult && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {initDoc?.algorithm || deferInitPayload.digestAlgorithm || "SHA-256"}
                </span>
              )}
            </div>

            <p className="text-[11px] text-[#57534E]">
              Calls{" "}
              <code className="font-mono text-[#111318]">
                POST /v1/pades/extend-defer-init
              </code>{" "}
              to resolve OCSP/CRL into <code className="font-mono text-[#111318]">/DSS</code>,
              reserve an <code className="font-mono text-[#111318]">/ETSI.RFC3161</code>{" "}
              DocTimeStamp placeholder, and return the imprint digest.
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                  Revocation Strategy (
                  <code className="font-mono text-[#111318]">revocationStrategy</code>)
                </label>
                <select
                  disabled={isLocked || !!deferInitResult}
                  value={deferInitPayload.revocationStrategy || "OCSP_CRL"}
                  onChange={(e) =>
                    onChangeDeferInitPayload({
                      ...deferInitPayload,
                      revocationStrategy: e.target.value as RevocationStrategy,
                    })
                  }
                  className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
                >
                  <option value="OCSP_CRL">OCSP_CRL (Prefer OCSP, Fallback CRL)</option>
                  <option value="OCSP_ONLY">OCSP_ONLY</option>
                  <option value="CRL_ONLY">CRL_ONLY</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                  Digest Algorithm (
                  <code className="font-mono text-[#111318]">digestAlgorithm</code>)
                </label>
                <select
                  disabled={isLocked || !!deferInitResult}
                  value={deferInitPayload.digestAlgorithm || "SHA-256"}
                  onChange={(e) =>
                    onChangeDeferInitPayload({
                      ...deferInitPayload,
                      digestAlgorithm: e.target.value as ExtendDigestAlgorithm,
                    })
                  }
                  className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
                >
                  {DIGEST_ALGORITHMS.map((algo) => (
                    <option key={algo} value={algo}>
                      {algo}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {imprintDigest && (
              <div className="code-surface space-y-1 break-all rounded-md p-2.5 font-mono text-[10px] text-sky-200">
                <div>
                  <span className="text-slate-400">payloadToSignBase64: </span>
                  {imprintDigest}
                </div>
                {initDoc?.byteRange && (
                  <div>
                    <span className="text-slate-400">byteRange: </span>
                    {initDoc.byteRange}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={onRunDeferPhase1Init}
              disabled={deferLoadingStep !== null || isLocked || !!deferInitResult}
              className="portal-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-35"
            >
              <Hash className="h-3.5 w-3.5" />
              {deferLoadingStep === 1
                ? "Embedding DSS & Computing DocTimeStamp Digest..."
                : deferInitResult
                  ? "Phase 1 Complete"
                  : "Step 1: POST /v1/pades/extend-defer-init"}
            </button>
          </div>

          {/* STEP 2: EXTERNAL TSA TOKEN */}
          <div
            className={`space-y-3 rounded-xl border p-4 text-xs transition ${
              activeTsaToken
                ? "border-emerald-200 bg-emerald-50/40"
                : "border-[#E6E3DC] bg-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#111318] font-mono text-[10px] font-semibold text-white">
                  2
                </span>
                <span className="font-semibold text-[#111318]">
                  External TSA: Obtain RFC 3161 TimeStampToken
                </span>
              </div>
              {activeTsaToken && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Token Ready
                </span>
              )}
            </div>

            <p className="text-[11px] text-[#57534E]">
              Sends only the message imprint digest to{" "}
              <code className="font-mono text-[#111318]">
                adesify-mock-pki (/api/mock-timestamp)
              </code>{" "}
              with <code className="font-mono text-[#111318]">certReq=true</code>, or
              paste your own external RFC 3161{" "}
              <code className="font-mono text-[#111318]">TimeStampToken</code> /{" "}
              <code className="font-mono text-[#111318]">TimeStampResp</code> below.
            </p>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                  Mock TSA Profile (
                  <code className="font-mono text-[#111318]">tsaProfile</code>)
                </label>
                <input
                  type="text"
                  disabled={isLocked || !deferInitResult}
                  value={mockTsaProfile}
                  onChange={(e) => onChangeMockTsaProfile(e.target.value)}
                  className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
                />
              </div>

              <button
                onClick={onRunExternalTsa}
                disabled={!deferInitResult || deferLoadingStep !== null || isLocked}
                className="portal-btn-primary flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium disabled:opacity-35"
              >
                <Stamp className="h-3.5 w-3.5" />
                {deferLoadingStep === 2
                  ? "Requesting RFC 3161 Token..."
                  : activeTsaToken
                    ? "Re-fetch Mock TSA Token"
                    : "Step 2: Fetch Token from adesify-mock-pki"}
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
                RFC 3161 Token (
                <code className="font-mono text-[#111318]">tsaTokenBase64</code>)
              </label>
              <textarea
                rows={2}
                disabled={isLocked || !deferInitResult}
                placeholder="Base64-encoded RFC 3161 TimeStampToken (auto-filled by Step 2 or paste externally)"
                value={deferCompletePayload.tsaTokenBase64}
                onChange={(e) =>
                  onChangeDeferCompletePayload({
                    ...deferCompletePayload,
                    tsaTokenBase64: e.target.value,
                  })
                }
                className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-[11px] disabled:opacity-50"
              />
            </div>
          </div>

          {/* PHASE 2: EXTEND DEFER COMPLETE */}
          <div className="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-white p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#111318] font-mono text-[10px] font-semibold text-white">
                  3
                </span>
                <span className="font-semibold text-[#111318]">
                  Phase 2: Verify Imprint &amp; Inject DocTimeStamp (PAdES-B-LTA)
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#8A847B]">
                B-LTA
              </span>
            </div>

            <p className="text-[11px] text-[#57534E]">
              Calls{" "}
              <code className="font-mono text-[#111318]">
                POST /v1/pades/extend-defer-complete
              </code>{" "}
              to verify the token imprint &amp; TSA trust chain and inject the archival
              DocTimeStamp into the placeholder.
            </p>

            <button
              onClick={onRunDeferPhase2Complete}
              disabled={!activeTsaToken || deferLoadingStep !== null || isLocked}
              className="portal-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-35"
            >
              <Send className="h-3.5 w-3.5" />
              {deferLoadingStep === 3
                ? "Verifying TSA Token & Finalizing PAdES-B-LTA..."
                : isLocked
                  ? "Step 3 Completed (Locked)"
                  : "Step 3: POST /v1/pades/extend-defer-complete"}
              {!isLocked && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
