"use client";

import React from "react";
import {
  FileSignature,
  FileText,
  KeyRound,
  Lock,
  Palette,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  MockPkiCertProfile,
  SignPassRequestDto,
} from "@/lib/adesify-types";
import {
  MOCK_PKI_CERT_PROFILES,
  SAMPLE_SEAL_SVG_BASE64,
} from "@/lib/payload-templates";

interface SignDirectFlowProps {
  payload: SignPassRequestDto;
  sourcePath: string;
  destPath: string;
  isLocked: boolean;
  selectedCert: MockPkiCertProfile;
  onSelectCert: (cert: MockPkiCertProfile) => void;
  onChangePayload: (next: SignPassRequestDto) => void;
  onExecute: () => void;
  loading: boolean;
}

export default function SignDirectFlow({
  payload,
  sourcePath,
  destPath,
  isLocked,
  selectedCert,
  onSelectCert,
  onChangePayload,
  onExecute,
  loading,
}: SignDirectFlowProps) {
  const doc = payload.documents[0];
  const field = doc?.fields?.[0];
  const textLayer = field?.appearance?.texts?.[0]?.value || "";
  const hasSealImage = Boolean(field?.appearance?.images?.length);
  const includeTsa = doc?.security?.padesProfile === "pades_b_t";

  const updateDoc = (patch: Partial<typeof doc>) => {
    if (isLocked) return;
    onChangePayload({
      ...payload,
      documents: [{ ...doc, ...patch }],
    });
  };

  const updateAppearanceText = (newText: string) => {
    if (!field || isLocked) return;
    updateDoc({
      fields: [
        {
          ...field,
          appearance: {
            ...field.appearance,
            texts: [
              {
                ...(field.appearance?.texts?.[0] || {}),
                value: newText,
              },
            ],
          },
        },
      ],
    });
  };

  const toggleSealImage = (enabled: boolean) => {
    if (!field || isLocked) return;
    updateDoc({
      fields: [
        {
          ...field,
          appearance: {
            ...field.appearance,
            images: enabled
              ? [
                {
                  value: SAMPLE_SEAL_SVG_BASE64,
                  fit: "contain",
                  alignment: {
                    horizontal: "right",
                    vertical: "center",
                    offsetX: -6,
                    offsetY: 0,
                  },
                },
              ]
              : [],
          },
        },
      ],
    });
  };

  const toggleTsa = (enabled: boolean) => {
    if (isLocked) return;
    updateDoc({
      security: {
        ...doc.security,
        padesProfile: enabled ? "pades_b_t" : "pades_b_b",
        tsaProfile: enabled ? "test" : undefined,
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Status / Context Banner */}
      {isLocked ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Step 2 Signed &amp; Locked:</strong> Signature applied. Reset scenario to re-sign.
            </span>
          </div>
          <span className="font-mono text-[10px] font-medium uppercase text-amber-800">
            locked
          </span>
        </div>
      ) : (
        <div className="space-y-1 border-l-2 border-[#1D4ED8] pl-3 text-xs">
          <div className="font-semibold text-[#111318]">
            Step 2: Direct Server-Side Signing
          </div>
          <p className="leading-relaxed text-[#57534E]">
            One-shot PAdES signing via <code className="font-mono text-[11px] text-[#111318]">/v1/pades/sign-direct</code> using a Mock-PKI{" "}
            <code className="font-mono text-[11px] text-[#111318]">.p12</code> keystore with real-time OCSP/CRL validation.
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

      {/* 1. Mock PKI Keystore Scenario Selector */}
      <div className="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
            <KeyRound className="h-3.5 w-3.5 text-[#57534E]" />
            1. PKCS#12 Keystore Scenario
          </span>
          <span
            className={`font-mono text-[10px] font-semibold ${
              selectedCert.status === "VALID" ? "text-emerald-700" : "text-rose-600"
            }`}
          >
            {selectedCert.status}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {MOCK_PKI_CERT_PROFILES.map((cert) => {
            const active = cert.id === selectedCert.id;
            const isGood = cert.status === "VALID";
            return (
              <button
                key={cert.id}
                disabled={isLocked}
                onClick={() => onSelectCert(cert)}
                className={`rounded-lg border p-2.5 text-left transition disabled:opacity-50 ${
                  active
                    ? isGood
                      ? "border-[#111318] bg-white text-[#111318] shadow-xs"
                      : "border-rose-500 bg-rose-50/70 text-[#111318]"
                    : "border-[#E6E3DC] bg-white/70 text-[#57534E] hover:border-[#D3CEC4] hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[#111318]">
                    {cert.label}
                  </span>
                  {isGood ? (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                  )}
                </div>
                <div className="mt-1 truncate font-mono text-[10px] text-[#8A847B]">
                  {cert.keystorePath}
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-1 rounded-lg border border-[#E6E3DC] bg-white px-3 py-2 text-[11px]">
          <div className="font-mono text-[#111318]">
            <span className="text-[#8A847B]">Subject DN:</span> {selectedCert.subjectDn}
          </div>
          <div
            className={`font-medium ${
              selectedCert.status === "VALID" ? "text-emerald-700" : "text-rose-600"
            }`}
          >
            Expected: {selectedCert.expectedOutcome}
          </div>
        </div>
      </div>

      {/* 2. RFC 3161 TSA */}
      <div className="flex items-center justify-between rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] px-4 py-3 text-xs">
        <div>
          <div className="font-semibold text-[#111318]">
            Include RFC 3161 Timestamp (PAdES-B-T)
          </div>
          <div className="text-[11px] text-[#57534E]">
            Uses TSA profile <code className="font-mono text-[#111318]">test</code> (adesify-mock-pki:8081/tsa)
          </div>
        </div>
        <input
          type="checkbox"
          disabled={isLocked}
          checked={includeTsa}
          onChange={(e) => toggleTsa(e.target.checked)}
          className="h-4 w-4 accent-[#111318] disabled:opacity-50"
        />
      </div>

      {/* 3. Visual Signature Appearance */}
      <div className="space-y-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
            <Palette className="h-3.5 w-3.5 text-[#57534E]" />
            2. Signature Appearance
          </span>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#111318]">
            <input
              type="checkbox"
              disabled={isLocked}
              checked={hasSealImage}
              onChange={(e) => toggleSealImage(e.target.checked)}
              className="accent-[#111318] disabled:opacity-50"
            />
            Include SVG Stamp
          </label>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[#57534E]">
            Appearance Text — <span className="font-mono text-[#1D4ED8]">{"{{cert:cn}}"} &amp; {"{{date:yyyy-MM-dd HH:mm:ss}}"}</span>
          </label>
          <textarea
            rows={3}
            disabled={isLocked}
            value={textLayer}
            onChange={(e) => updateAppearanceText(e.target.value)}
            className="portal-input w-full rounded-md p-2 font-mono text-xs disabled:opacity-50"
          />
        </div>

        {field && (
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block font-mono text-[10px] text-[#8A847B]">X (pt)</label>
              <input
                type="number"
                disabled={isLocked}
                value={field.location.x ?? 72}
                onChange={(e) =>
                  updateDoc({
                    fields: [
                      {
                        ...field,
                        location: {
                          ...field.location,
                          x: Number(e.target.value),
                        },
                      },
                    ],
                  })
                }
                className="portal-input mt-0.5 w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-[#8A847B]">Y (pt)</label>
              <input
                type="number"
                disabled={isLocked}
                value={field.location.y ?? 160}
                onChange={(e) =>
                  updateDoc({
                    fields: [
                      {
                        ...field,
                        location: {
                          ...field.location,
                          y: Number(e.target.value),
                        },
                      },
                    ],
                  })
                }
                className="portal-input mt-0.5 w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-[#8A847B]">Border Hex</label>
              <input
                type="text"
                disabled={isLocked}
                value={field.appearance?.boxStyle?.borderColor || "#1E3A8A"}
                onChange={(e) =>
                  updateDoc({
                    fields: [
                      {
                        ...field,
                        appearance: {
                          ...field.appearance,
                          boxStyle: {
                            ...field.appearance?.boxStyle,
                            borderColor: e.target.value,
                          },
                        },
                      },
                    ],
                  })
                }
                className="portal-input mt-0.5 w-full rounded-md px-2 py-1 font-mono text-xs disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-[#8A847B]">Fill Hex</label>
              <input
                type="text"
                disabled={isLocked}
                value={field.appearance?.boxStyle?.backgroundColor || "#F8FAFC"}
                onChange={(e) =>
                  updateDoc({
                    fields: [
                      {
                        ...field,
                        appearance: {
                          ...field.appearance,
                          boxStyle: {
                            ...field.appearance?.boxStyle,
                            backgroundColor: e.target.value,
                          },
                        },
                      },
                    ],
                  })
                }
                className="portal-input mt-0.5 w-full rounded-md px-2 py-1 font-mono text-xs disabled:opacity-50"
              />
            </div>
          </div>
        )}
      </div>

      {/* Execute Button */}
      <button
        onClick={onExecute}
        disabled={loading || isLocked}
        className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium transition disabled:opacity-35 ${
          selectedCert.status === "VALID"
            ? "portal-btn-primary"
            : "bg-rose-600 text-white hover:bg-rose-700"
        }`}
      >
        <Send className="h-3.5 w-3.5" />
        {loading
          ? "Validating OCSP/CRL & Applying Signature..."
          : isLocked
            ? "Step 2 Completed (Locked)"
            : selectedCert.status === "VALID"
              ? `POST /v1/pades/sign-direct — Sign with ${selectedCert.commonName}`
              : `Test Negative Scenario (${selectedCert.status}) — Expect HTTP 400`}
      </button>
    </div>
  );
}
