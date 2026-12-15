"use client";

import React, { useState } from "react";
import {
  Check,
  Code2,
  Copy,
  FileJson,
  Sparkles,
  Terminal,
  Clock,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  formatPayloadForDisplay,
  generateCodeSnippet,
  SnippetLanguage,
} from "@/lib/code-generator";

interface DevInspectorProps {
  endpoint: string;
  method: "GET" | "POST";
  schemaName: string;
  requestPayload: unknown;
  responsePayload: unknown;
  statusCode: number | null;
  source: string | null;
  durationMs: number | null;
}

export default function DevInspector({
  endpoint,
  method,
  schemaName,
  requestPayload,
  responsePayload,
  statusCode,
  source,
  durationMs,
}: DevInspectorProps) {
  const [activeTab, setActiveTab] = useState<"request" | "response" | "code">(
    "request"
  );
  const [language, setLanguage] = useState<SnippetLanguage>("curl");
  const [truncateBase64, setTruncateBase64] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const getActiveContent = (): string => {
    if (activeTab === "request") {
      return formatPayloadForDisplay(requestPayload, truncateBase64);
    }
    if (activeTab === "response") {
      return responsePayload
        ? formatPayloadForDisplay(responsePayload, truncateBase64)
        : "// Execute the workflow action on the left to inspect the live response from adesify-pades.";
    }
    return generateCodeSnippet(language, endpoint, method, requestPayload);
  };

  const handleCopy = () => {
    const content =
      activeTab === "request"
        ? JSON.stringify(requestPayload, null, 2)
        : getActiveContent();
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isSuccess = statusCode !== null && statusCode >= 200 && statusCode < 300;

  return (
    <div className="flex flex-col h-full bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      {/* Top Endpoint Bar */}
      <div className="p-3 bg-slate-950 border-b border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                method === "POST"
                  ? "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                  : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
              }`}
            >
              {method}
            </span>
            <code className="text-xs font-mono text-white font-semibold truncate">
              {endpoint}
            </code>
          </div>

          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shrink-0">
            <Sparkles className="w-3 h-3" />
            {schemaName}
          </span>
        </div>

        {/* Status & Telemetry Row */}
        {statusCode !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[11px]">
            <div className="flex items-center gap-2">
              {isSuccess ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-mono font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  HTTP {statusCode} OK
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-400 font-mono font-medium">
                  <XCircle className="w-3.5 h-3.5" />
                  HTTP {statusCode} Rejected
                </span>
              )}

              {durationMs !== null && (
                <span className="inline-flex items-center gap-1 text-slate-400 font-mono">
                  <Clock className="w-3 h-3" />
                  {durationMs} ms
                </span>
              )}
            </div>

            {source && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                Source:{" "}
                <strong className="text-slate-200">
                  {source === "live-docker-engine"
                    ? "Docker (adesify-pades)"
                    : "Simulator Fallback"}
                </strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Inspector Tabs */}
      <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-xs">
          <button
            onClick={() => setActiveTab("request")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition ${
              activeTab === "request"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            Request Payload
          </button>

          <button
            onClick={() => setActiveTab("response")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition ${
              activeTab === "response"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Response
            {statusCode !== null && (
              <span
                className={`w-2 h-2 rounded-full ${
                  isSuccess ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
            )}
          </button>

          <button
            onClick={() => setActiveTab("code")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition ${
              activeTab === "code"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Code Gen
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab !== "code" ? (
            <label className="flex items-center gap-1 text-[11px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={truncateBase64}
                onChange={(e) => setTruncateBase64(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              Compact Base64
            </label>
          ) : (
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SnippetLanguage)}
              className="bg-slate-950 border border-slate-700 text-slate-200 text-[11px] rounded px-2 py-0.5"
            >
              <option value="curl">cURL</option>
              <option value="typescript">TypeScript (fetch)</option>
              <option value="java">Java (HttpClient)</option>
              <option value="python">Python (requests)</option>
            </select>
          )}

          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 transition"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code / JSON Viewer */}
      <div className="flex-1 p-3.5 bg-slate-950 overflow-auto max-h-[580px]">
        <pre className="text-[11px] leading-relaxed font-mono text-slate-200 whitespace-pre-wrap break-all">
          {getActiveContent()}
        </pre>
      </div>
    </div>
  );
}

