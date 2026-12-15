"use client";

import React from "react";
import { Archive, Clock, FileText, Lock, Send, ShieldCheck } from "lucide-react";
import {
  ExtendRequestDto,
  ExtendTargetLevel,
  RevocationStrategy,
} from "@/lib/adesify-types";

interface ExtendFlowProps {
  payload: ExtendRequestDto;
  sourcePath: string;
  destPath: string;
  isLocked: boolean;
  onChangePayload: (next: ExtendRequestDto) => void;
  onExecute: () => void;
  loading: boolean;
}

export default function ExtendFlow({
  payload,
  sourcePath,
  destPath,
  isLocked,
  onChangePayload,
  onExecute,
  loading,
}: ExtendFlowProps) {
  return (
    <div className="space-y-4">
      {isLocked ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Step 3 Extended &amp; Locked:</strong> LTV validation tokens (DSS) and archival timestamp appended.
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
            Upgrades signatures to <strong className="font-medium text-[#111318]">PAdES-B-LT</strong> or{" "}
            <strong className="font-medium text-[#111318]">PAdES-B-LTA</strong> by embedding AIA OCSP/CRL data into the PDF Document Security Store (DSS).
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
            <span className="block font-sans text-[10px] text-[#8A847B]">Source PDF (Step 2)</span>
            <span className="block truncate text-[#111318]">{sourcePath}</span>
          </div>
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">Destination PDF (Step 3)</span>
            <span className="block truncate text-[#1D4ED8]">{destPath}</span>
          </div>
        </div>
      </div>

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
            Target LTV Level (<code className="font-mono text-[#111318]">targetLevel</code>)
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
            Revocation Strategy (<code className="font-mono text-[#111318]">revocationStrategy</code>)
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
            TSA Profile (<code className="font-mono text-[#111318]">tsaProfile</code>)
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
            TSA Bearer Token (<code className="font-mono text-[#111318]">tsaBearerToken</code>, optional)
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
            Embeds <code className="font-mono text-[#111318]">/Certs</code>, <code className="font-mono text-[#111318]">/OCSPs</code>, <code className="font-mono text-[#111318]">/CRLs</code>, and <code className="font-mono text-[#111318]">/VRI</code> for long-term offline validation.
          </p>
        </div>
        <div className="rounded-xl border border-[#E6E3DC] bg-white p-3.5">
          <div className="flex items-center gap-1.5 font-mono font-semibold text-[#111318]">
            <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" />
            /ETSI.RFC3161 DocTimestamp
          </div>
          <p className="mt-1 leading-relaxed text-[#57534E]">
            In <code className="font-mono text-[#111318]">B-LTA</code> mode, appends an archival timestamp sealing the DSS dictionary.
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
          : `POST /v1/pades/extend — Upgrade to PAdES-${payload.targetLevel || "B-LTA"}`}
      </button>
    </div>
  );
}
