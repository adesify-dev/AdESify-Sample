"use client";

import React from "react";
import {
  CheckCircle2,
  FileText,
  SearchCheck,
  Send,
  ShieldCheck,
  XCircle,
  Layers,
} from "lucide-react";
import {
  VerificationResponseDto,
  VerifyRequestDto,
} from "@/lib/adesify-types";

interface VerifyFlowProps {
  payload: VerifyRequestDto;
  sourcePath: string;
  isLocked: boolean;
  verificationResult: VerificationResponseDto | null;
  onChangePayload: (next: VerifyRequestDto) => void;
  onExecute: () => void;
  loading: boolean;
}

export default function VerifyFlow({
  payload,
  sourcePath,
  isLocked,
  verificationResult,
  onChangePayload,
  onExecute,
  loading,
}: VerifyFlowProps) {
  const includeFields = Boolean(payload.diagnostics?.includeFields);

  return (
    <div className="space-y-4">
      <div className="space-y-1 border-l-2 border-emerald-600 pl-3 text-xs">
        <div className="font-semibold text-[#111318]">
          Step 4: Cryptographic Verification &amp; Field Diagnostics
        </div>
        <p className="leading-relaxed text-[#57534E]">
          Verifies byte-range digests, X.509 chains, OCSP/CRL revocation, and LTV status via{" "}
          <code className="font-mono text-[11px] text-[#111318]">/v1/pades/verify</code>.
        </p>
      </div>

      {/* Chained File Path */}
      <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
          <FileText className="h-3.5 w-3.5 text-[#57534E]" />
          Document Chaining
        </span>
        <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2 font-mono text-[11px]">
          <span className="block font-sans text-[10px] text-[#8A847B]">Source PDF to Verify</span>
          <span className="block truncate text-emerald-700">{sourcePath}</span>
        </div>
      </div>

      {/* Options */}
      <div className="flex items-center justify-between rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] px-4 py-3 text-xs">
        <div>
          <div className="font-semibold text-[#111318]">
            Include Field Diagnostics (<code className="font-mono text-[11px] font-normal text-[#57534E]">diagnostics.includeFields</code>)
          </div>
          <div className="text-[11px] text-[#57534E]">
            Overlays extracted AcroForm &amp; widget coordinates on the PDF canvas.
          </div>
        </div>
        <input
          type="checkbox"
          disabled={isLocked}
          checked={includeFields}
          onChange={(e) =>
            onChangePayload({
              ...payload,
              diagnostics: {
                includeFields: e.target.checked,
              },
            })
          }
          className="h-4 w-4 accent-[#111318] disabled:opacity-50"
        />
      </div>

      {/* Execute Button */}
      <button
        onClick={onExecute}
        disabled={loading || isLocked}
        className="portal-btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium disabled:opacity-35"
      >
        <Send className="h-3.5 w-3.5" />
        {loading
          ? "Performing Cryptographic Verification..."
          : isLocked
            ? "Verification Completed"
            : "POST /v1/pades/verify — Verify Current PDF"}
      </button>

      {/* Verification Report */}
      {verificationResult && (
        <div className="space-y-3">
          <div
            className={`flex items-center gap-3 rounded-xl border p-4 ${
              verificationResult.valid
                ? "border-emerald-200 bg-emerald-50/60"
                : "border-rose-200 bg-rose-50/60"
            }`}
          >
            {verificationResult.valid ? (
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
            )}
            <div>
              <div className="text-xs font-semibold text-[#111318]">
                {verificationResult.valid
                  ? "All Digital Signatures Cryptographically Valid"
                  : "Signature Verification Failed or No Signatures Found"}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#57534E]">
                {verificationResult.documentId || "doc-nda-01"} · {verificationResult.signatureCount} signature(s)
              </div>
            </div>
          </div>

          {verificationResult.signatures?.map((sig, i) => (
            <div
              key={i}
              className="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-white p-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-[#EFECE6] pb-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#111318]">
                    {sig.signatureName}
                  </span>
                  <span className="font-semibold text-[#111318]">{sig.signerName}</span>
                </div>
                <span className="font-mono text-[10px] text-[#8A847B] tabular-nums">
                  {new Date(sig.signingTime).toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-3">
                {[
                  { label: "ByteRange Valid", ok: sig.valid },
                  { label: "Covers Whole PDF", ok: sig.coversWholeDocument },
                  { label: "Unmodified", ok: !sig.documentModified },
                  { label: "X.509 Trusted", ok: sig.certificateValid },
                  { label: "LTV (DSS)", ok: sig.ltvEnabled },
                  { label: "RFC 3161 TSA", ok: sig.timestampValid },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center gap-1.5 rounded-md border border-[#E6E3DC] bg-[#FAF9F6] px-2 py-1.5"
                  >
                    {item.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    )}
                    <span className="text-[#111318]">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {verificationResult.diagnostics?.fields && (
            <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-white p-4 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[#111318]">
                <Layers className="h-3.5 w-3.5 text-[#57534E]" />
                Extracted Field Diagnostics ({verificationResult.diagnostics.fields.length})
              </div>
              <div className="divide-y divide-[#EFECE6] rounded-lg border border-[#E6E3DC]">
                {verificationResult.diagnostics.fields.map((f, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-[11px]"
                  >
                    <div>
                      <span className="font-semibold text-emerald-700">[{f.fieldType}]</span>{" "}
                      <span className="text-[#111318]">{f.fieldName}</span>
                    </div>
                    <div className="text-[10px] text-[#8A847B] tabular-nums">
                      p.{f.page} · x={f.coordinates?.x}, y={f.coordinates?.y}, {f.coordinates?.width}×{f.coordinates?.height} · ro={String(f.readOnly)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
