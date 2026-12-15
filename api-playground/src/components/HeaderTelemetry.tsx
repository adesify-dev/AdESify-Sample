"use client";

import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Terminal,
  X,
  RefreshCw,
  XCircle,
} from "lucide-react";

interface HeaderTelemetryProps {
  appKey: string;
  onAppKeyChange: (key: string) => void;
}

export default function HeaderTelemetry({
  appKey,
  onAppKeyChange,
}: HeaderTelemetryProps) {
  const [showApiModal, setShowApiModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeEndpoint, setActiveEndpoint] = useState<"/v1/health" | "/v1/info">(
    "/v1/health"
  );
  const [apiResponse, setApiResponse] = useState<unknown>(null);
  const [apiStatus, setApiStatus] = useState<number | null>(null);

  const callStatusApi = async (endpoint: "/v1/health" | "/v1/info") => {
    setActiveEndpoint(endpoint);
    setLoading(true);
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
      };
      if (appKey) {
        headers["X-App-Key"] = appKey;
        headers["Authorization"] = `Bearer ${appKey}`;
      }
      const res = await fetch(`/api/adesify${endpoint}`, { headers });
      const data = await res.json();
      setApiResponse(data);
      setApiStatus(res.status);
    } catch {
      setApiResponse({ error: "Failed to reach adesify-pades container" });
      setApiStatus(503);
    } finally {
      setLoading(false);
    }
  };

  const openModal = () => {
    setShowApiModal(true);
    callStatusApi("/v1/health");
  };

  const isOk = apiStatus !== null && apiStatus >= 200 && apiStatus < 300;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#E6E3DC] bg-[#F8F7F4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1360px] flex-wrap items-center justify-between gap-4 px-5 sm:px-8">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <img
              src="/adesify_icon_light.png"
              alt="AdESify"
              className="h-6 w-6 object-contain"
            />
            <span className="text-[14px] font-semibold tracking-[-0.02em] text-[#111318]">
              AdESify
            </span>
            <span className="text-[#D3CEC4]">/</span>
            <span className="text-[13px] font-medium text-[#57534E]">
              API Playground
            </span>
            <span className="ml-0.5 rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#57534E]">
              OpenAPI 3.1
            </span>
          </div>

          {/* Right Controls: App Key Input & Health Modal Button */}
          <div className="flex items-center gap-2.5">
            <div className="portal-input flex items-center rounded-lg px-2.5 py-1.5">
              <KeyRound className="mr-2 h-3.5 w-3.5 shrink-0 text-[#8A847B]" />
              <input
                type="text"
                value={appKey}
                onChange={(e) => onAppKeyChange(e.target.value)}
                placeholder="X-App-Key (optional)"
                title="Your AdESify App Key or Engine JWT token (passed via X-App-Key header)"
                className="w-44 bg-transparent font-mono text-xs text-[#111318] placeholder:text-[#8A847B] focus:outline-none sm:w-56"
              />
              {appKey && (
                <span className="ml-1.5 font-mono text-[10px] font-semibold text-emerald-700">
                  SET
                </span>
              )}
            </div>

            <div className="hidden h-4 w-px bg-[#E6E3DC] sm:block" />

            <button
              onClick={openModal}
              className="portal-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              Engine Health &amp; Info
            </button>
          </div>
        </div>
      </header>

      {/* Modal for GET /v1/health and GET /v1/info */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4 backdrop-blur-[2px]">
          <div className="portal-surface w-full max-w-2xl overflow-hidden rounded-xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6E3DC] bg-[#FAF9F6] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#111318]" />
                <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-[#111318]">
                  Engine Telemetry &amp; Entitlement APIs
                </h2>
              </div>
              <button
                onClick={() => setShowApiModal(false)}
                className="rounded-md p-1 text-[#8A847B] transition hover:bg-[#EFECE6] hover:text-[#111318]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <p className="text-[#57534E]">
                Query <code className="font-mono text-[#111318]">adesify-pades</code> readiness and license quota consumption.
              </p>

              {/* Endpoint Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-0.5">
                  <button
                    onClick={() => callStatusApi("/v1/health")}
                    className={`rounded-md px-3 py-1 font-mono text-[11px] font-medium transition ${
                      activeEndpoint === "/v1/health"
                        ? "bg-[#111318] text-white"
                        : "text-[#57534E] hover:text-[#111318]"
                    }`}
                  >
                    GET /v1/health
                  </button>
                  <button
                    onClick={() => callStatusApi("/v1/info")}
                    className={`rounded-md px-3 py-1 font-mono text-[11px] font-medium transition ${
                      activeEndpoint === "/v1/info"
                        ? "bg-[#111318] text-white"
                        : "text-[#57534E] hover:text-[#111318]"
                    }`}
                  >
                    GET /v1/info
                  </button>
                </div>

                <button
                  onClick={() => callStatusApi(activeEndpoint)}
                  className="portal-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                  Send Request
                </button>
              </div>

              {/* cURL command preview */}
              <div className="code-surface rounded-lg p-3 font-mono text-[11px] leading-relaxed">
                curl -X GET &quot;http://localhost:18080{activeEndpoint}&quot; \
                <br />
                &nbsp;&nbsp;-H &quot;Accept: application/json&quot; \
                <br />
                &nbsp;&nbsp;-H &quot;X-App-Key: {appKey || "$ADESIFY_APP_KEY"}&quot;
              </div>

              {/* Response Box */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#57534E]">Response Body</span>
                  {apiStatus !== null && (
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono font-medium ${
                        isOk ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {isOk ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      HTTP {apiStatus}
                    </span>
                  )}
                </div>
                <pre
                  className={`code-surface max-h-64 overflow-auto rounded-lg p-3.5 font-mono text-[11px] leading-relaxed ${
                    isOk ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  {JSON.stringify(apiResponse, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
