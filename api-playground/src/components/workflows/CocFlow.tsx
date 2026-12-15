"use client";

import React from "react";
import { Award, FileText, Lock, Plus, Send, Trash2, Users } from "lucide-react";
import { GenerateCocRequestDto } from "@/lib/adesify-types";

interface CocFlowProps {
  payload: GenerateCocRequestDto;
  destPath: string;
  isLocked: boolean;
  onChangePayload: (next: GenerateCocRequestDto) => void;
  onExecute: () => void;
  loading: boolean;
}

export default function CocFlow({
  payload,
  destPath,
  isLocked,
  onChangePayload,
  onExecute,
  loading,
}: CocFlowProps) {
  const participants = payload.participants || [];
  const auditLogs = payload.auditLogs || [];

  const addAuditEvent = () => {
    if (isLocked) return;
    onChangePayload({
      ...payload,
      auditLogs: [
        ...auditLogs,
        {
          timestamp: new Date().toISOString(),
          event: "ENVELOPE_SEALED",
          participantName: participants[0]?.name || "Alice Tan (VP Legal)",
          actorName: "AdESify Engine",
          sessionContext: {
            ipAddress: "203.0.113.99",
            device: "AdESify Automated Worker",
            authMethod: "SYSTEM_JWT",
          },
          customDetails: ["Final tamper-evident seal verified"],
        },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1 border-l-2 border-[#1D4ED8] pl-3 text-xs">
        <div className="font-semibold text-[#111318]">
          Generate Certificate of Completion
        </div>
        <p className="leading-relaxed text-[#57534E]">
          Renders a tamper-evident audit trail PDF via <code className="font-mono text-[11px] text-[#111318]">/v1/pades/prepare-coc</code> with participants, session context, and chronological events.
        </p>
      </div>

      {/* Destination Path */}
      <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-[#111318]">
          <FileText className="h-3.5 w-3.5 text-[#57534E]" />
          Output Specification
        </span>
        <div className="rounded-lg border border-[#E6E3DC] bg-white px-3 py-2 font-mono text-[11px]">
          <span className="block font-sans text-[10px] text-[#8A847B]">Destination CoC PDF</span>
          <span className="block truncate text-[#1D4ED8]">{destPath}</span>
        </div>
      </div>

      {/* Envelope Metadata */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">Envelope ID</label>
          <input
            type="text"
            disabled={isLocked}
            value={payload.envelopeId}
            onChange={(e) =>
              onChangePayload({ ...payload, envelopeId: e.target.value })
            }
            className="portal-input w-full rounded-md px-2 py-1.5 font-mono text-xs disabled:opacity-50"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">Transaction ID</label>
          <input
            type="text"
            disabled={isLocked}
            value={payload.transactionId}
            onChange={(e) =>
              onChangePayload({ ...payload, transactionId: e.target.value })
            }
            className="portal-input w-full rounded-md px-2 py-1.5 font-mono text-xs disabled:opacity-50"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">DocMDP Level</label>
          <select
            disabled={isLocked}
            value={payload.docMdpLevel || 2}
            onChange={(e) =>
              onChangePayload({
                ...payload,
                docMdpLevel: Number(e.target.value) as 1 | 2 | 3,
              })
            }
            className="portal-input w-full rounded-md px-2 py-1.5 font-mono text-xs disabled:opacity-50"
          >
            <option value={1}>1 — No Changes</option>
            <option value={2}>2 — Forms &amp; Signing</option>
            <option value={3}>3 — Forms &amp; Annotations</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className="mb-1 block text-[11px] font-medium text-[#57534E]">Envelope Subject</label>
          <input
            type="text"
            disabled={isLocked}
            value={payload.subject}
            onChange={(e) =>
              onChangePayload({ ...payload, subject: e.target.value })
            }
            className="portal-input w-full rounded-md px-2.5 py-1.5 text-xs disabled:opacity-50"
          />
        </div>
      </div>

      {/* Participants */}
      <div className="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-[#111318]">
          <Users className="h-3.5 w-3.5 text-[#57534E]" />
          Participants ({participants.length})
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {participants.map((p, idx) => (
            <div
              key={idx}
              className="space-y-1 rounded-lg border border-[#E6E3DC] bg-white p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#111318]">{p.name}</span>
                <span className="font-mono text-[10px] font-medium text-emerald-700">
                  {p.status}
                </span>
              </div>
              <div className="text-[11px] text-[#57534E]">
                {p.role} · {p.email}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Logs */}
      <div className="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#111318]">
            Audit Events ({auditLogs.length})
          </span>
          {!isLocked && (
            <button
              onClick={addAuditEvent}
              className="portal-btn-secondary inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium"
            >
              <Plus className="h-3 w-3 text-[#57534E]" />
              Add Event
            </button>
          )}
        </div>

        <div className="max-h-48 space-y-1.5 overflow-auto pr-1">
          {auditLogs.map((log, i) => (
            <div
              key={i}
              className="flex items-start justify-between gap-2 rounded-lg border border-[#E6E3DC] bg-white p-2.5 text-[11px]"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-[#111318]">{log.event}</span>
                  <span className="text-[#57534E]">by {log.participantName}</span>
                </div>
                <div className="font-mono text-[10px] text-[#8A847B]">
                  IP: {log.sessionContext?.ipAddress} · Auth: {log.sessionContext?.authMethod}
                </div>
                {log.customDetails?.[0] && (
                  <div className="text-[#57534E]">{log.customDetails[0]}</div>
                )}
              </div>
              {!isLocked && auditLogs.length > 1 && (
                <button
                  onClick={() =>
                    onChangePayload({
                      ...payload,
                      auditLogs: auditLogs.filter((_, idx) => idx !== i),
                    })
                  }
                  className="rounded p-1 text-[#8A847B] transition hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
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
          ? "Rendering Certificate of Completion PDF..."
          : isLocked
          ? "CoC Generated (Locked)"
          : "POST /v1/pades/prepare-coc — Generate Audit Trail PDF"}
      </button>
    </div>
  );
}
