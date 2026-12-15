"use client";

import React, { useState, useRef } from "react";
import {
  Crosshair,
  Download,
  Eye,
  FileText,
  Layers,
  Upload,
  CheckCircle2,
  RotateCcw,
  Move,
  Maximize2,
  MousePointerClick,
} from "lucide-react";
import { FieldDiagnosticDto, FieldDto } from "@/lib/adesify-types";
import { SAMPLE_TEMPLATES } from "@/lib/sample-pdf-generator";

export interface FieldGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

type InteractionMode = "idle" | "hover-move" | "dragging" | "hover-resize" | "resizing";
type ResizeDirection = "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w";

interface PdfStageProps {
  pdfBase64: string;
  documentLabel: string;
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  onUploadPdf: (base64: string, filename: string) => void;
  activeFields?: FieldDto[];
  diagnosticFields?: FieldDiagnosticDto[];
  onPickCoordinate?: (coords: { x: number; y: number }) => void;
  onUpdateFieldGeometry?: (fieldIndex: number, geometry: FieldGeometry) => void;
}

export default function PdfStage({
  pdfBase64,
  documentLabel,
  selectedTemplateId,
  onSelectTemplate,
  onUploadPdf,
  activeFields = [],
  diagnosticFields = [],
  onPickCoordinate,
  onUpdateFieldGeometry,
}: PdfStageProps) {
  const [viewMode, setViewMode] = useState<"interactive" | "native">("interactive");
  const [selectedFieldIdx, setSelectedFieldIdx] = useState<number>(0);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("idle");
  const [hoverCoords, setHoverCoords] = useState<{ x: number; y: number } | null>(
    null
  );

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    type: "move" | "resize";
    fieldIndex: number;
    resizeDir?: ResizeDirection;
    startClientX: number;
    startClientY: number;
    initialGeom: FieldGeometry;
    hasMoved: boolean;
  } | null>(null);

  // Standard A4 PDF points: 595 x 842
  const PDF_WIDTH = 595;
  const PDF_HEIGHT = 842;
  const MIN_WIDTH = 50;
  const MIN_HEIGHT = 20;

  const startMove = (e: React.MouseEvent, idx: number, geom: FieldGeometry) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedFieldIdx(idx);
    setInteractionMode("dragging");
    dragStateRef.current = {
      type: "move",
      fieldIndex: idx,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialGeom: geom,
      hasMoved: false,
    };
  };

  const startResize = (
    e: React.MouseEvent,
    idx: number,
    dir: ResizeDirection,
    geom: FieldGeometry
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedFieldIdx(idx);
    setInteractionMode("resizing");
    dragStateRef.current = {
      type: "resize",
      fieldIndex: idx,
      resizeDir: dir,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialGeom: geom,
      hasMoved: false,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    setHoverCoords({
      x: Math.max(0, Math.min(PDF_WIDTH, Math.round(relX * PDF_WIDTH))),
      y: Math.max(0, Math.min(PDF_HEIGHT, Math.round((1 - relY) * PDF_HEIGHT))),
    });

    const drag = dragStateRef.current;
    if (!drag || !onUpdateFieldGeometry) return;

    const deltaPxX = e.clientX - drag.startClientX;
    const deltaPxY = e.clientY - drag.startClientY;

    if (Math.abs(deltaPxX) > 2 || Math.abs(deltaPxY) > 2) {
      drag.hasMoved = true;
    }

    // Convert pixel deltas to PDF point deltas (note: PDF Y axis increases upward)
    const deltaPdfX = (deltaPxX / rect.width) * PDF_WIDTH;
    const deltaPdfY = -(deltaPxY / rect.height) * PDF_HEIGHT;

    const init = drag.initialGeom;

    if (drag.type === "move") {
      const nextX = Math.round(
        Math.max(0, Math.min(PDF_WIDTH - init.width, init.x + deltaPdfX))
      );
      const nextY = Math.round(
        Math.max(0, Math.min(PDF_HEIGHT - init.height, init.y + deltaPdfY))
      );
      onUpdateFieldGeometry(drag.fieldIndex, {
        ...init,
        x: nextX,
        y: nextY,
      });
    } else if (drag.type === "resize" && drag.resizeDir) {
      let { x, y, width, height } = init;
      const dir = drag.resizeDir;

      // East (right edge)
      if (dir.includes("e")) {
        width = Math.max(
          MIN_WIDTH,
          Math.min(PDF_WIDTH - x, Math.round(init.width + deltaPdfX))
        );
      }
      // West (left edge)
      if (dir.includes("w")) {
        const maxDeltaX = init.width - MIN_WIDTH;
        const clampedDx = Math.max(-init.x, Math.min(maxDeltaX, deltaPdfX));
        x = Math.round(init.x + clampedDx);
        width = Math.round(init.width - clampedDx);
      }
      // North (top edge in PDF coords = y + height)
      if (dir.includes("n")) {
        height = Math.max(
          MIN_HEIGHT,
          Math.min(PDF_HEIGHT - y, Math.round(init.height + deltaPdfY))
        );
      }
      // South (bottom edge in PDF coords = y)
      if (dir.includes("s")) {
        const maxDeltaY = init.height - MIN_HEIGHT;
        const clampedDy = Math.max(-init.y, Math.min(maxDeltaY, deltaPdfY));
        y = Math.round(init.y + clampedDy);
        height = Math.round(init.height - clampedDy);
      }

      onUpdateFieldGeometry(drag.fieldIndex, { x, y, width, height });
    }
  };

  const endInteraction = () => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      setInteractionMode("idle");
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.hasMoved) return;
    if (!onPickCoordinate && !onUpdateFieldGeometry) return;
    // Only move via background click if clicking directly on the page background
    if (e.target !== e.currentTarget) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;

    const activeField = activeFields[selectedFieldIdx] || activeFields[0];
    const w = activeField?.location?.width ?? 210;
    const h = activeField?.location?.height ?? 68;

    const pdfX = Math.max(
      10,
      Math.min(PDF_WIDTH - w - 10, Math.round(relX * PDF_WIDTH - w / 2))
    );
    const pdfY = Math.max(
      10,
      Math.min(PDF_HEIGHT - h - 10, Math.round((1 - relY) * PDF_HEIGHT - h / 2))
    );

    if (onUpdateFieldGeometry && activeField) {
      onUpdateFieldGeometry(selectedFieldIdx, {
        x: pdfX,
        y: pdfY,
        width: w,
        height: h,
      });
    } else if (onPickCoordinate) {
      onPickCoordinate({ x: pdfX, y: pdfY });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleDownload = () => {
    const link = document.createElement("a");
    link.href = `data:application/pdf;base64,${pdfBase64}`;
    link.download = `${documentLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")}.pdf`;
    link.click();
  };

  // Dynamic Mode Indicator
  const renderInteractionBadge = () => {
    const currentField = activeFields[selectedFieldIdx] || activeFields[0];
    const g = currentField?.location;

    if (interactionMode === "dragging" || interactionMode === "hover-move") {
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-amber-700">
          <Move className="h-3.5 w-3.5" />
          {interactionMode === "dragging"
            ? `dragging · x=${g?.x ?? 0}, y=${g?.y ?? 0}`
            : "drag to reposition"}
        </span>
      );
    }

    if (interactionMode === "resizing" || interactionMode === "hover-resize") {
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#1D4ED8]">
          <Maximize2 className="h-3.5 w-3.5" />
          {interactionMode === "resizing"
            ? `resizing · ${g?.width ?? 0} × ${g?.height ?? 0} pt`
            : "drag handle to resize"}
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#57534E]">
        <MousePointerClick className="h-3.5 w-3.5 text-[#8A847B]" />
        drag field to move · handles to resize
      </span>
    );
  };

  return (
    <div className="portal-surface flex flex-col overflow-hidden rounded-xl">
      {/* Stage Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-[#57534E]" />
          <span className="truncate text-xs font-semibold text-[#111318]">
            {documentLabel}
          </span>
          <span className="font-mono text-[10px] text-[#8A847B] tabular-nums">
            {Math.round((pdfBase64.length * 3) / 4 / 1024)} KB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Template Picker */}
          <select
            value={selectedTemplateId}
            onChange={(e) => onSelectTemplate(e.target.value)}
            className="portal-input rounded-md px-2 py-1 text-xs"
          >
            {SAMPLE_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.filename}
              </option>
            ))}
          </select>

          <button
            onClick={() => onSelectTemplate(selectedTemplateId)}
            title="Reset PDF to clean template"
            className="portal-btn-secondary inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium"
          >
            <RotateCcw className="h-3 w-3 text-[#57534E]" />
            Reset
          </button>

          {/* Upload custom PDF */}
          <label className="portal-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium">
            <Upload className="h-3 w-3 text-[#57534E]" />
            <span>Upload</span>
            <input
              type="file"
              accept="application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {/* Download PDF */}
          <button
            onClick={handleDownload}
            className="portal-btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium"
          >
            <Download className="h-3 w-3" />
            <span>Download</span>
          </button>

          {/* View Mode Toggle */}
          <div className="flex items-center rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-0.5 text-xs">
            <button
              onClick={() => setViewMode("interactive")}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                viewMode === "interactive"
                  ? "bg-[#111318] text-white"
                  : "text-[#57534E] hover:text-[#111318]"
              }`}
            >
              <Layers className="h-3 w-3" />
              Interactive
            </button>
            <button
              onClick={() => setViewMode("native")}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                viewMode === "native"
                  ? "bg-[#111318] text-white"
                  : "text-[#57534E] hover:text-[#111318]"
              }`}
            >
              <Eye className="h-3 w-3" />
              Native PDF
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Mode Status & Live Coordinate Bar */}
      {viewMode === "interactive" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] bg-[#FAF9F6] px-4 py-2 text-[11px]">
          {renderInteractionBadge()}

          <div className="flex items-center gap-3 font-mono tabular-nums">
            {hoverCoords && (
              <span className="inline-flex items-center gap-1 text-[#57534E]">
                <Crosshair className="h-3 w-3 text-[#1D4ED8]" />
                x={hoverCoords.x}, y={hoverCoords.y}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Stage Content (Archival Mat) */}
      <div
        className="flex items-center justify-center bg-[#ECE9E2] p-6"
        onMouseUp={endInteraction}
        onMouseLeave={endInteraction}
      >
        {viewMode === "native" ? (
          <iframe
            title="Native PDF Preview"
            src={`data:application/pdf;base64,${pdfBase64}`}
            className="h-[640px] w-full rounded-lg border border-[#D3CEC4] bg-white shadow-sm"
          />
        ) : (
          <div
            ref={canvasRef}
            onClick={handleCanvasClick}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={endInteraction}
            onMouseLeave={() => {
              setHoverCoords(null);
              endInteraction();
            }}
            className={`relative aspect-[595/842] w-full max-w-[490px] select-none overflow-hidden bg-white text-[#111318] shadow-[0_6px_28px_rgba(17,19,24,0.10)] ring-1 ring-black/8 ${
              interactionMode === "dragging"
                ? "cursor-grabbing"
                : interactionMode === "resizing"
                ? "cursor-nwse-resize"
                : "cursor-crosshair"
            }`}
          >
            {/* PDF Page Visual Header */}
            <div className="bg-slate-900 text-white px-4 py-3 pointer-events-none">
              <div className="text-[10px] font-bold tracking-wider uppercase text-blue-300">
                {selectedTemplateId === "board-resolution"
                  ? "REF: BR-2026-0892 | QUORUM: 2-OF-2"
                  : "REF: MSA-2026-1001 | CLASSIFICATION: CONFIDENTIAL"}
              </div>
              <div className="text-xs font-bold mt-0.5">
                {selectedTemplateId === "board-resolution"
                  ? "BOARD OF DIRECTORS RESOLUTION — AUTHORIZED SIGNATORY"
                  : "MUTUAL NON-DISCLOSURE & MASTER SERVICES AGREEMENT"}
              </div>
            </div>

            {/* Document Status Banner */}
            <div className="mx-4 mt-2.5 px-2.5 py-1.5 rounded bg-emerald-50 border border-emerald-300 flex items-center gap-1.5 text-[10px] text-emerald-800 font-medium pointer-events-none">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate">{documentLabel}</span>
            </div>

            {/* Document Clauses */}
            <div className="px-5 py-3 space-y-2.5 text-[10px] leading-relaxed text-slate-600 pointer-events-none">
              <div>
                <p className="font-bold text-slate-800">
                  1. CRYPTOGRAPHIC &amp; ETSI PAdES COMPLIANCE
                </p>
                <p>
                  This document is processed via the AdESify PAdES Engine (
                  <code className="text-blue-700">adesify-pades</code>) using
                  X.509 certificates, AIA OCSP, CRLDP, and RFC 3161 TSA services
                  provided by{" "}
                  <code className="text-indigo-700">adesify-mock-pki</code>.
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-800">
                  2. DOCUMENT PERMISSIONS (DocMDP) &amp; DYNAMIC PLACEHOLDERS
                </p>
                <p>
                  Dynamic fields automatically resolve{" "}
                  <code className="bg-slate-100 px-1 rounded">
                    {"{{cert:cn}}"}
                  </code>{" "}
                  from the signer&apos;s certificate Subject DN and{" "}
                  <code className="bg-slate-100 px-1 rounded">
                    {"{{date:yyyy-MM-dd HH:mm:ss}}"}
                  </code>{" "}
                  at signing time.
                </p>
              </div>
            </div>

            {/* Anchor Zone Box near bottom of page */}
            <div
              className="absolute left-[8.4%] right-[8.4%] bg-slate-50 border border-dashed border-slate-300 rounded p-2 pointer-events-none"
              style={{
                bottom: `${(130 / PDF_HEIGHT) * 100}%`,
                height: `${(165 / PDF_HEIGHT) * 100}%`,
              }}
            >
              <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">
                Execution &amp; Digital Signature Block
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[9px] font-mono text-slate-400">
                <div>
                  Anchor 1:{" "}
                  <span className="bg-amber-100 text-amber-800 px-1 py-0.5 rounded">
                    {"{{SIGNATURE_1}}"}
                  </span>
                </div>
                <div>
                  Anchor 2:{" "}
                  <span className="bg-amber-100 text-amber-800 px-1 py-0.5 rounded">
                    {"{{SIGNATURE_2}}"}
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Draggable & Resizable Configured Fields */}
            {activeFields.map((field, idx) => {
              const x = field.location?.x ?? 72;
              const y = field.location?.y ?? 160;
              const w = field.location?.width ?? 200;
              const h = field.location?.height ?? 65;
              const geom: FieldGeometry = { x, y, width: w, height: h };

              const leftPct = (x / PDF_WIDTH) * 100;
              const bottomPct = (y / PDF_HEIGHT) * 100;
              const widthPct = (w / PDF_WIDTH) * 100;
              const heightPct = (h / PDF_HEIGHT) * 100;

              const isSelected = idx === selectedFieldIdx;
              const isBeingDragged =
                isSelected && interactionMode === "dragging";
              const isBeingResized =
                isSelected && interactionMode === "resizing";

              const textVal =
                field.appearance?.texts?.[0]?.value ||
                field.value ||
                `${field.type.toUpperCase()}: ${field.fieldId}`;

              return (
                <div
                  key={`${field.fieldId}-${idx}`}
                  onMouseDown={(e) => startMove(e, idx, geom)}
                  onMouseEnter={() => {
                    if (interactionMode === "idle") {
                      setInteractionMode("hover-move");
                    }
                  }}
                  onMouseLeave={() => {
                    if (
                      interactionMode === "hover-move" ||
                      interactionMode === "hover-resize"
                    ) {
                      setInteractionMode("idle");
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFieldIdx(idx);
                  }}
                  style={{
                    left: `${leftPct}%`,
                    bottom: `${bottomPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    borderColor: isSelected
                      ? "#2563EB"
                      : field.appearance?.boxStyle?.borderColor || "#1E3A8A",
                    backgroundColor:
                      field.appearance?.boxStyle?.backgroundColor || "#EFF6FF",
                  }}
                  className={`group absolute border-2 rounded shadow-md p-1.5 flex flex-col justify-between transition-shadow ${
                    isBeingDragged
                      ? "cursor-grabbing ring-4 ring-amber-400/50 z-20 shadow-xl"
                      : isBeingResized
                      ? "ring-4 ring-purple-400/50 z-20 shadow-xl"
                      : isSelected
                      ? "cursor-grab ring-2 ring-blue-500/40 z-10"
                      : "cursor-grab hover:ring-2 hover:ring-blue-400/30"
                  }`}
                >
                  {/* Top Header inside Field Box with Mode Icon */}
                  <div className="flex items-center justify-between gap-1 pointer-events-none">
                    <span className="inline-flex items-center gap-1 text-[8px] font-bold uppercase px-1 py-0.2 rounded bg-blue-900 text-white">
                      {isBeingResized ? (
                        <Maximize2 className="w-2.5 h-2.5 text-purple-300" />
                      ) : (
                        <Move className="w-2.5 h-2.5 text-amber-300" />
                      )}
                      {field.fieldId}
                    </span>
                    <span className="text-[8px] font-mono text-slate-600 bg-white/80 px-1 rounded">
                      {x},{y} ({w}×{h})
                    </span>
                  </div>

                  {/* Field Preview Text */}
                  <div className="text-[8px] font-mono leading-tight text-blue-950 whitespace-pre-line line-clamp-2 pointer-events-none">
                    {textVal}
                  </div>

                  {/* 8 Resize Handles (Corners & Edges) */}
                  {/* Bottom-Right (SE) Corner Handle */}
                  <div
                    title="Drag to resize width & height"
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      if (
                        interactionMode !== "dragging" &&
                        interactionMode !== "resizing"
                      ) {
                        setInteractionMode("hover-resize");
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.stopPropagation();
                      if (interactionMode === "hover-resize") {
                        setInteractionMode("hover-move");
                      }
                    }}
                    onMouseDown={(e) => startResize(e, idx, "se", geom)}
                    className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white rounded-sm cursor-nwse-resize shadow flex items-center justify-center hover:scale-125 transition-transform"
                  />

                  {/* Top-Right (NE) Corner Handle */}
                  <div
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      if (
                        interactionMode !== "dragging" &&
                        interactionMode !== "resizing"
                      ) {
                        setInteractionMode("hover-resize");
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.stopPropagation();
                      if (interactionMode === "hover-resize") {
                        setInteractionMode("hover-move");
                      }
                    }}
                    onMouseDown={(e) => startResize(e, idx, "ne", geom)}
                    className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-blue-600 border-2 border-white rounded-sm cursor-nesw-resize shadow opacity-0 group-hover:opacity-100 hover:scale-125 transition"
                  />

                  {/* Bottom-Left (SW) Corner Handle */}
                  <div
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      if (
                        interactionMode !== "dragging" &&
                        interactionMode !== "resizing"
                      ) {
                        setInteractionMode("hover-resize");
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.stopPropagation();
                      if (interactionMode === "hover-resize") {
                        setInteractionMode("hover-move");
                      }
                    }}
                    onMouseDown={(e) => startResize(e, idx, "sw", geom)}
                    className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-blue-600 border-2 border-white rounded-sm cursor-nesw-resize shadow opacity-0 group-hover:opacity-100 hover:scale-125 transition"
                  />

                  {/* Top-Left (NW) Corner Handle */}
                  <div
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      if (
                        interactionMode !== "dragging" &&
                        interactionMode !== "resizing"
                      ) {
                        setInteractionMode("hover-resize");
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.stopPropagation();
                      if (interactionMode === "hover-resize") {
                        setInteractionMode("hover-move");
                      }
                    }}
                    onMouseDown={(e) => startResize(e, idx, "nw", geom)}
                    className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-blue-600 border-2 border-white rounded-sm cursor-nwse-resize shadow opacity-0 group-hover:opacity-100 hover:scale-125 transition"
                  />

                  {/* East (Right) Edge Handle */}
                  <div
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      if (
                        interactionMode !== "dragging" &&
                        interactionMode !== "resizing"
                      ) {
                        setInteractionMode("hover-resize");
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.stopPropagation();
                      if (interactionMode === "hover-resize") {
                        setInteractionMode("hover-move");
                      }
                    }}
                    onMouseDown={(e) => startResize(e, idx, "e", geom)}
                    className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-4 bg-blue-500 border border-white rounded-sm cursor-ew-resize opacity-0 group-hover:opacity-100"
                  />

                  {/* South (Bottom) Edge Handle */}
                  <div
                    onMouseEnter={(e) => {
                      e.stopPropagation();
                      if (
                        interactionMode !== "dragging" &&
                        interactionMode !== "resizing"
                      ) {
                        setInteractionMode("hover-resize");
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.stopPropagation();
                      if (interactionMode === "hover-resize") {
                        setInteractionMode("hover-move");
                      }
                    }}
                    onMouseDown={(e) => startResize(e, idx, "s", geom)}
                    className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-4 h-2 bg-blue-500 border border-white rounded-sm cursor-ns-resize opacity-0 group-hover:opacity-100"
                  />
                </div>
              );
            })}

            {/* Verification Diagnostics Overlay (/v1/pades/verify) */}
            {diagnosticFields.map((diag, idx) => {
              const x = diag.coordinates?.x ?? 72;
              const y = diag.coordinates?.y ?? 160;
              const w = diag.coordinates?.width ?? 200;
              const h = diag.coordinates?.height ?? 65;

              return (
                <div
                  key={`diag-${diag.fieldName}-${idx}`}
                  style={{
                    left: `${(x / PDF_WIDTH) * 100}%`,
                    bottom: `${(y / PDF_HEIGHT) * 100}%`,
                    width: `${(w / PDF_WIDTH) * 100}%`,
                    height: `${(h / PDF_HEIGHT) * 100}%`,
                  }}
                  className="absolute border-2 border-emerald-600 bg-emerald-500/15 rounded p-1 flex flex-col justify-between pointer-events-none"
                >
                  <span className="text-[8px] font-bold bg-emerald-700 text-white px-1 rounded w-fit">
                    VERIFIED {diag.fieldType}: {diag.fieldName}
                  </span>
                  <span className="text-[8px] font-mono text-emerald-950 bg-white/80 px-1 rounded">
                    readOnly={String(diag.readOnly)} • ({x},{y},{w}×{h})
                  </span>
                </div>
              );
            })}

            {/* Footer */}
            <div className="absolute bottom-2 left-4 right-4 flex justify-between text-[8px] text-slate-400 border-t border-slate-200 pt-1 pointer-events-none">
              <span>AdESify PAdES Showcase • ETSI EN 319 142</span>
              <span>Page 1 of 1 (595 × 842 pt)</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
