"use client";

import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  CloudCog,
  FileText,
  Hash,
  KeyRound,
  Lock,
  Send,
} from "lucide-react";
import {
  DeferCompleteRequestDto,
  DeferInitRequestDto,
  DeferInitResponseDto,
  MockPkiCertProfile,
} from "@/lib/adesify-types";
import { MOCK_PKI_CERT_PROFILES } from "@/lib/payload-templates";

interface SignDeferFlowProps {
  initPayload: DeferInitRequestDto;
  completePayload: DeferCompleteRequestDto;
  initResult: DeferInitResponseDto | null;
  externalSignature: string | null;
  sourcePath: string;
  destPath: string;
  isLocked: boolean;
  selectedCert: MockPkiCertProfile;
  onSelectCert: (cert: MockPkiCertProfile) => void;
  onChangeInitPayload: (next: DeferInitRequestDto) => void;
  onChangeCompletePayload: (next: DeferCompleteRequestDto) => void;
  onRunPhase1Init: () => void;
  onRunExternalHsmSign: () => void;
  onRunPhase2Complete: () => void;
  loadingStep: 1 | 2 | 3 | null;
}

export default function SignDeferFlow({
  initPayload,
  completePayload,
  initResult,
  externalSignature,
  sourcePath,
  destPath,
  isLocked,
  selectedCert,
  onSelectCert,
  onRunPhase1Init,
  onRunExternalHsmSign,
  onRunPhase2Complete,
  loadingStep,
}: SignDeferFlowProps) {
  return (
    <div className="space-y-4">
      {isLocked ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Step 2 Deferred Sign Completed &amp; Locked:</strong> External HSM signature injected.
            </span>
          </div>
          <span className="font-mono text-[10px] font-medium uppercase text-amber-800">
            locked
          </span>
        </div>
      ) : (
        <div className="space-y-1 border-l-2 border-[#1D4ED8] pl-3 text-xs">
          <div className="font-semibold text-[#111318]">
            Step 2: Two-Phase Deferred / Remote HSM Signing
          </div>
          <p className="leading-relaxed text-[#57534E]">
            For Cloud HSMs and CSC remote signers where the private key never leaves the vault.
          </p>
        </div>
      )}

      {/* Chained File Paths */}
      <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
          <FileText className="h-3.5 w-3.5 text-[#57534E]" />
          Document Chaining
        </span>
        <div className="grid grid-cols-1 gap-2 font-mono text-[11px] sm:grid-cols-2">
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">Source PDF (Step 1)</span>
            <span className="block truncate text-[#111318]">{sourcePath}</span>
          </div>
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">Destination PDF (Step 2)</span>
            <span className="block truncate text-[#1D4ED8]">{destPath}</span>
          </div>
        </div>
      </div>

      {/* Signer Certificate Chain Selection */}
      <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <label className="block font-semibold text-[#111318]">
          Remote Signer Identity (<code className="font-mono text-[11px] font-normal text-[#57534E]">certificateChainBase64</code>)
        </label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {MOCK_PKI_CERT_PROFILES.slice(0, 3).map((cert) => (
            <button
              key={cert.id}
              disabled={isLocked}
              onClick={() => onSelectCert(cert)}
              className={`rounded-lg border p-2.5 text-left transition disabled:opacity-50 ${
                selectedCert.id === cert.id
                  ? "border-[#111318] bg-white text-[#111318] shadow-xs"
                  : "border-[#E6E3DC] bg-white/70 text-[#57534E] hover:border-[#D3CEC4] hover:bg-white"
              }`}
            >
              <div className="truncate text-[11px] font-semibold text-[#111318]">
                {cert.commonName}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[#8A847B]">
                {cert.status}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 3-Step Interactive Stepper */}
      <div className="space-y-3">
        {/* PHASE 1: INIT */}
        <div
          className={`space-y-2.5 rounded-xl border p-4 text-xs transition ${
            initResult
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
                Phase 1: Reserve ByteRange &amp; Compute SHA-256 Digest
              </span>
            </div>
            {initResult && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {initResult.estimatedSignatureSize} B reserved
              </span>
            )}
          </div>

          <p className="text-[11px] text-[#57534E]">
            Calls <code className="font-mono text-[#111318]">POST /v1/pades/sign-defer-init</code> with{" "}
            <code className="font-mono text-[#111318]">{initPayload.digestAlgorithm}</code>.
          </p>

          {initResult && (
            <div className="code-surface break-all rounded-md p-2.5 font-mono text-[10px] text-sky-200">
              <span className="text-slate-400">SHA-256: </span>
              {initResult.hash}
            </div>
          )}

          <button
            onClick={onRunPhase1Init}
            disabled={loadingStep !== null || isLocked || !!initResult}
            className="portal-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-35"
          >
            <Hash className="h-3.5 w-3.5" />
            {loadingStep === 1
              ? "Computing Document ByteRange Digest..."
              : initResult
                ? "Phase 1 Complete"
                : "Step 1: POST /v1/pades/sign-defer-init"}
          </button>
        </div>

        {/* STEP 2: EXTERNAL HSM */}
        <div
          className={`space-y-2.5 rounded-xl border p-4 text-xs transition ${
            externalSignature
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
                External HSM: Sign Digest via adesify-mock-pki
              </span>
            </div>
            {externalSignature && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Signed
              </span>
            )}
          </div>

          <p className="text-[11px] text-[#57534E]">
            Sends only the 32-byte SHA-256 hash to <code className="font-mono text-[#111318]">adesify-mock-pki</code>. The PDF never leaves your environment.
          </p>

          {externalSignature && (
            <div className="code-surface truncate rounded-md p-2.5 font-mono text-[10px] text-sky-200">
              <span className="text-slate-400">signatureBase64: </span>
              {externalSignature.slice(0, 72)}...
            </div>
          )}

          <button
            onClick={onRunExternalHsmSign}
            disabled={!initResult || loadingStep !== null || isLocked || !!externalSignature}
            className="portal-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-35"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {loadingStep === 2
              ? "Signing Digest in Remote HSM..."
              : externalSignature
                ? "External HSM Signature Received"
                : "Step 2: Sign Digest with adesify-mock-pki"}
          </button>
        </div>

        {/* PHASE 2: COMPLETE */}
        <div className="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-white p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#111318] font-mono text-[10px] font-semibold text-white">
                3
              </span>
              <span className="font-semibold text-[#111318]">
                Phase 2: Inject Signature &amp; RFC 3161 Timestamp
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#8A847B]">
              tsa: {completePayload.document.tsaProfile || "test"}
            </span>
          </div>

          <p className="text-[11px] text-[#57534E]">
            Calls <code className="font-mono text-[#111318]">POST /v1/pades/sign-defer-complete</code> to validate the chain via OCSP/CRL and embed the CMS container.
          </p>

          <button
            onClick={onRunPhase2Complete}
            disabled={!externalSignature || loadingStep !== null || isLocked}
            className="portal-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-35"
          >
            <Send className="h-3.5 w-3.5" />
            {loadingStep === 3
              ? "Injecting Signature & Validating Chain..."
              : isLocked
                ? "Step 2 Completed (Locked)"
                : "Step 3: POST /v1/pades/sign-defer-complete"}
            {!isLocked && <ArrowRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
