"use client";

import React from "react";
import {
  Anchor,
  Crosshair,
  FileText,
  Lock,
  Plus,
  Send,
  Trash2,
  Upload,
  CheckCircle2,
} from "lucide-react";
import { EnvelopeRequestDto, FieldDto, FieldType } from "@/lib/adesify-types";
import { SAMPLE_TEMPLATES } from "@/lib/sample-pdf-generator";

interface PrepareFlowProps {
  payload: EnvelopeRequestDto;
  originalFilename: string;
  sourcePath: string;
  destPath: string;
  isLocked: boolean;
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  onUploadPdf: (base64: string, filename: string) => void;
  onChangePayload: (next: EnvelopeRequestDto) => void;
  onExecute: () => void;
  loading: boolean;
}

export default function PrepareFlow({
  payload,
  originalFilename,
  sourcePath,
  destPath,
  isLocked,
  selectedTemplateId,
  onSelectTemplate,
  onUploadPdf,
  onChangePayload,
  onExecute,
  loading,
}: PrepareFlowProps) {
  const doc = payload.documents[0];
  const fields = doc?.fields || [];

  const updateFields = (nextFields: FieldDto[]) => {
    if (isLocked) return;
    onChangePayload({
      ...payload,
      documents: [
        {
          ...doc,
          fields: nextFields,
        },
      ],
    });
  };

  const addField = (type: FieldType) => {
    if (isLocked) return;
    const id = `${type}_${fields.length + 1}`;
    const newField: FieldDto = {
      fieldId: id,
      type,
      readOnly: false,
      value:
        type === "text"
          ? "Approved by {{cert:cn}}"
          : type === "date"
            ? "{{date:yyyy-MM-dd}}"
            : undefined,
      location: {
        page: 1,
        x: 72 + fields.length * 30,
        y: 160,
        width: type === "signature" ? 210 : 160,
        height: type === "signature" ? 68 : 26,
      },
    };
    updateFields([...fields, newField]);
  };

  const updateSingleField = (idx: number, patch: Partial<FieldDto>) => {
    if (isLocked) return;
    const next = [...fields];
    next[idx] = { ...next[idx], ...patch };
    updateFields(next);
  };

  const removeField = (idx: number) => {
    if (isLocked) return;
    updateFields(fields.filter((_, i) => i !== idx));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLocked) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      onUploadPdf(base64, file.name);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      {/* Status / Context Banner */}
      {isLocked ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Step 1 Prepared &amp; Locked:</strong> AcroForm fields allocated. Reset scenario to edit.
            </span>
          </div>
          <span className="font-mono text-[10px] font-medium uppercase text-amber-800">
            locked
          </span>
        </div>
      ) : (
        <div className="space-y-1 border-l-2 border-[#1D4ED8] pl-3 text-xs">
          <div className="font-semibold text-[#111318]">
            Step 1: Document Upload &amp; Field Preparation
          </div>
          <p className="leading-relaxed text-[#57534E]">
            Pre-allocate AcroForm fields via <code className="font-mono text-[11px] text-[#111318]">/v1/pades/prepare</code> and configure{" "}
            <strong className="font-medium text-[#111318]">DocMDP</strong> permissions.
          </p>
        </div>
      )}

      {/* 1. Document Upload & File Path Chaining */}
      <div className="space-y-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
            <FileText className="h-3.5 w-3.5 text-[#57534E]" />
            1. Source Document
          </span>

          {!isLocked && (
            <div className="flex items-center gap-1.5">
              <select
                value={selectedTemplateId}
                onChange={(e) => onSelectTemplate(e.target.value)}
                className="portal-input rounded-md px-2 py-1 text-xs"
              >
                {SAMPLE_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    Template: {t.filename}
                  </option>
                ))}
              </select>

              <label className="portal-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium">
                <Upload className="h-3 w-3 text-[#57534E]" />
                Upload PDF
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>

        {/* Chained File Paths */}
        <div className="grid grid-cols-1 gap-2 font-mono text-[11px] sm:grid-cols-2">
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">
              Source PDF (Input)
            </span>
            <span className="block truncate text-[#111318]">{sourcePath}</span>
          </div>
          <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
            <span className="block font-sans text-[10px] text-[#8A847B]">
              Destination PDF (Output)
            </span>
            <span className="block truncate text-[#1D4ED8]">{destPath}</span>
          </div>
        </div>
      </div>

      {/* 2. DocMDP Permissions & Envelope Config */}
      <div className="space-y-3 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
          <Lock className="h-3.5 w-3.5 text-[#57534E]" />
          2. Permissions &amp; Identifiers
        </span>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
              DocMDP Level
            </label>
            <select
              disabled={isLocked}
              value={payload.docMdpLevel ?? 2}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  docMdpLevel: Number(e.target.value) as 1 | 2 | 3,
                })
              }
              className="portal-input w-full rounded-md px-2.5 py-1.5 text-xs disabled:opacity-50"
            >
              <option value={1}>1 — No Changes</option>
              <option value={2}>2 — Forms &amp; Signing</option>
              <option value={3}>3 — Forms &amp; Annotations</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
              Envelope ID
            </label>
            <input
              type="text"
              disabled={isLocked}
              value={payload.envelope.envelopeId}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  envelope: { envelopeId: e.target.value },
                })
              }
              className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#57534E]">
              Document ID
            </label>
            <input
              type="text"
              disabled={isLocked}
              value={doc.documentId}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  documents: [{ ...doc, documentId: e.target.value }],
                })
              }
              className="portal-input w-full rounded-md px-2.5 py-1.5 font-mono text-xs disabled:opacity-50"
            />
          </div>
        </div>
      </div>

      {/* 3. Field Builder List */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#111318]">
            AcroForm Fields ({fields.length})
          </span>
          {!isLocked && (
            <div className="flex flex-wrap gap-1">
              {(
                ["signature", "text", "date", "initial", "stamp"] as FieldType[]
              ).map((t) => (
                <button
                  key={t}
                  onClick={() => addField(t)}
                  className="portal-btn-secondary inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium capitalize"
                >
                  <Plus className="h-3 w-3 text-[#57534E]" />
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {fields.map((field, idx) => {
          const hasAnchor = Boolean(field.location?.textAnchor);
          return (
            <div
              key={idx}
              className="space-y-3 rounded-xl border border-[#E6E3DC] bg-white p-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#111318]">
                    {field.type}
                  </span>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={field.fieldId}
                    onChange={(e) =>
                      updateSingleField(idx, { fieldId: e.target.value })
                    }
                    className="portal-input w-36 rounded-md px-2 py-1 font-mono text-xs disabled:opacity-50"
                  />
                </div>

                {!isLocked && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        updateSingleField(idx, {
                          location: {
                            ...field.location,
                            textAnchor: hasAnchor
                              ? undefined
                              : {
                                searchPattern: "{{SIGNATURE_1}}",
                                occurrence: 1,
                                offsetX: 0,
                                offsetY: -10,
                              },
                          },
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                        hasAnchor
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-[#E6E3DC] bg-[#FAF9F6] text-[#57534E] hover:text-[#111318]"
                      }`}
                    >
                      {hasAnchor ? (
                        <>
                          <Anchor className="h-3 w-3" /> Anchor
                        </>
                      ) : (
                        <>
                          <Crosshair className="h-3 w-3" /> XY Coords
                        </>
                      )}
                    </button>

                    {fields.length > 1 && (
                      <button
                        onClick={() => removeField(idx)}
                        className="rounded p-1 text-[#8A847B] transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Coordinates Grid */}
              <div className="grid grid-cols-4 gap-2">
                {(["x", "y", "width", "height"] as const).map((coordKey) => (
                  <div key={coordKey}>
                    <label className="block font-mono text-[10px] uppercase text-[#8A847B]">
                      {coordKey} (pt)
                    </label>
                    <input
                      type="number"
                      disabled={isLocked}
                      value={field.location[coordKey] ?? 0}
                      onChange={(e) =>
                        updateSingleField(idx, {
                          location: {
                            ...field.location,
                            [coordKey]: Number(e.target.value),
                          },
                        })
                      }
                      className="portal-input mt-0.5 w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums disabled:opacity-50"
                    />
                  </div>
                ))}
              </div>

              {/* Anchor Configuration */}
              {hasAnchor && field.location.textAnchor && (
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-2.5">
                  <div className="col-span-2">
                    <label className="mb-0.5 block text-[10px] font-medium text-amber-900">
                      Anchor Search Pattern
                    </label>
                    <select
                      disabled={isLocked}
                      value={field.location.textAnchor.searchPattern}
                      onChange={(e) =>
                        updateSingleField(idx, {
                          location: {
                            ...field.location,
                            textAnchor: {
                              ...field.location.textAnchor!,
                              searchPattern: e.target.value,
                            },
                          },
                        })
                      }
                      className="portal-input w-full rounded-md px-2 py-1 font-mono text-xs disabled:opacity-50"
                    >
                      <option value="{{SIGNATURE_1}}">{"{{SIGNATURE_1}}"}</option>
                      <option value="{{SIGNATURE_2}}">{"{{SIGNATURE_2}}"}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-medium text-amber-900">
                      Occurrence
                    </label>
                    <input
                      type="number"
                      disabled={isLocked}
                      min={1}
                      value={field.location.textAnchor.occurrence ?? 1}
                      onChange={(e) =>
                        updateSingleField(idx, {
                          location: {
                            ...field.location,
                            textAnchor: {
                              ...field.location.textAnchor!,
                              occurrence: Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="portal-input w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums disabled:opacity-50"
                    />
                  </div>
                </div>
              )}

              {/* Default Value */}
              {field.type !== "signature" && (
                <div>
                  <label className="mb-0.5 block text-[10px] font-medium text-[#57534E]">
                    Field Value (supports {"{{cert:cn}}"} &amp; {"{{date:yyyy-MM-dd}}"})
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={field.value || ""}
                    onChange={(e) =>
                      updateSingleField(idx, { value: e.target.value })
                    }
                    className="portal-input w-full rounded-md px-2 py-1 font-mono text-xs disabled:opacity-50"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Execute Button */}
      <button
        onClick={onExecute}
        disabled={loading || isLocked}
        className="portal-btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium disabled:opacity-35"
      >
        <Send className="h-3.5 w-3.5" />
        {loading
          ? "Allocating AcroForm Fields..."
          : isLocked
            ? "Step 1 Completed (Locked)"
            : "POST /v1/pades/prepare — Prepare Document"}
      </button>
    </div>
  );
}
