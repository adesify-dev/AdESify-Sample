"use client";

import React, { useState, useCallback, useEffect } from "react";
import {
  Archive,
  Award,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudCog,
  Code2,
  Copy,
  FileJson,
  FileSignature,
  Layers,
  RotateCcw,
  SearchCheck,
  Sliders,
  Sparkles,
  Terminal,
  XCircle,
  Lock,
} from "lucide-react";
import HeaderTelemetry from "@/components/HeaderTelemetry";
import PdfStage, { FieldGeometry } from "@/components/PdfStage";
import PrepareFlow from "@/components/workflows/PrepareFlow";
import SignDirectFlow from "@/components/workflows/SignDirectFlow";
import SignDeferFlow from "@/components/workflows/SignDeferFlow";
import ExtendFlow from "@/components/workflows/ExtendFlow";
import VerifyFlow from "@/components/workflows/VerifyFlow";
import CocFlow from "@/components/workflows/CocFlow";

import { buildSamplePdfBase64 } from "@/lib/sample-pdf-generator";
import {
  createCocTemplate,
  createDeferCompleteTemplate,
  createDeferInitTemplate,
  createExtendDeferCompleteTemplate,
  createExtendDeferInitTemplate,
  createExtendTemplate,
  createPrepareTemplate,
  createSignDirectTemplate,
  createVerifyTemplate,
  MOCK_PKI_CERT_PROFILES,
} from "@/lib/payload-templates";
import {
  formatPayloadForDisplay,
  generateCodeSnippet,
  SnippetLanguage,
} from "@/lib/code-generator";
import {
  DeferCompleteRequestDto,
  DeferInitRequestDto,
  DeferInitResponseDto,
  EnvelopeRequestDto,
  ExtendDeferCompleteRequestDto,
  ExtendDeferInitRequestDto,
  ExtendMode,
  ExtendRequestDto,
  FieldDto,
  GenerateCocRequestDto,
  MockPkiCertProfile,
  SignPassRequestDto,
  VerificationResponseDto,
  VerifyRequestDto,
} from "@/lib/adesify-types";

type ScenarioId =
  | "direct-signing"
  | "deferred-signing"
  | "coc-audit"
  | "standalone-verify";

type StepId =
  | "prepare"
  | "sign-direct"
  | "sign-defer"
  | "extend"
  | "verify"
  | "coc";

type LeftPaneTab = "controls" | "request" | "response" | "code";

interface StepConfig {
  id: StepId;
  title: string;
  endpoint: string;
  schemaName: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STEP_META: Record<StepId, StepConfig> = {
  prepare: {
    id: "prepare",
    title: "1. Prepare Fields",
    endpoint: "/v1/pades/prepare",
    schemaName: "EnvelopeRequestDto",
    icon: Layers,
  },
  "sign-direct": {
    id: "sign-direct",
    title: "2. Direct Sign (PKCS#12)",
    endpoint: "/v1/pades/sign-direct",
    schemaName: "SignPassRequestDto",
    icon: FileSignature,
  },
  "sign-defer": {
    id: "sign-defer",
    title: "2. 2-Phase Deferred Sign (HSM)",
    endpoint: "/v1/pades/sign-defer-init",
    schemaName: "DeferInitRequestDto",
    icon: CloudCog,
  },
  extend: {
    id: "extend",
    title: "3. Extend (LTV B-LT / B-LTA)",
    endpoint: "/v1/pades/extend-direct",
    schemaName: "ExtendRequestDto",
    icon: Archive,
  },
  verify: {
    id: "verify",
    title: "4. Verify & Inspect",
    endpoint: "/v1/pades/verify",
    schemaName: "VerifyRequestDto",
    icon: SearchCheck,
  },
  coc: {
    id: "coc",
    title: "Generate Certificate of Completion",
    endpoint: "/v1/pades/prepare-coc",
    schemaName: "GenerateCocRequestDto",
    icon: Award,
  },
};

const SCENARIOS: {
  id: ScenarioId;
  name: string;
  description: string;
  steps: StepId[];
  defaultStep: StepId;
}[] = [
  {
    id: "direct-signing",
    name: "Scenario 1: Direct Server-Side Signing",
    description:
      "One-shot PAdES signing using server-side PKCS#12 (.p12) keystores, with step-by-step preparation, LTV extension, and verification.",
    steps: ["prepare", "sign-direct", "extend", "verify"],
    defaultStep: "prepare",
  },
  {
    id: "deferred-signing",
    name: "Scenario 2: Remote HSM / 2-Phase Deferred Signing",
    description:
      "Two-phase signing (/sign-defer-init & /sign-defer-complete) where the SHA-256 digest is signed externally by adesify-mock-pki (Cloud HSM / CSC).",
    steps: ["prepare", "sign-defer", "extend", "verify"],
    defaultStep: "prepare",
  },
  {
    id: "coc-audit",
    name: "Scenario 3: Certificate of Completion (Audit CoC)",
    description:
      "Generate a standalone, tamper-evident Certificate of Completion PDF detailing signers, IP addresses, authentication methods, and audit logs.",
    steps: ["coc"],
    defaultStep: "coc",
  },
  {
    id: "standalone-verify",
    name: "Scenario 4: Standalone PDF Verification",
    description:
      "Cryptographically verify any signed PDF and extract visual coordinates of all embedded AcroForm and signature widgets.",
    steps: ["verify"],
    defaultStep: "verify",
  },
];

export default function ShowcasePage() {
  // App Key configuration state
  const [appKey, setAppKey] = useState<string>("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("adesify_app_key");
      if (saved) setAppKey(saved);
    } catch {}
  }, []);

  const handleAppKeyChange = (val: string) => {
    setAppKey(val);
    try {
      localStorage.setItem("adesify_app_key", val);
    } catch {}
  };

  const [activeScenarioId, setActiveScenarioId] =
    useState<ScenarioId>("direct-signing");
  const [activeStep, setActiveStep] = useState<StepId>("prepare");
  const [leftPaneTab, setLeftPaneTab] = useState<LeftPaneTab>("controls");

  // Track completed steps per scenario to lock inputs
  const [completedSteps, setCompletedSteps] = useState<
    Record<string, boolean>
  >({});

  // Document state & Filename Chaining
  const [originalFilename, setOriginalFilename] = useState<string>(
    "sample_nda.pdf"
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    "nda-anchor"
  );
  const [currentPdfBase64, setCurrentPdfBase64] = useState<string>(() =>
    buildSamplePdfBase64("nda-anchor")
  );
  const [initialBase64, setInitialBase64] = useState<string>(() =>
    buildSamplePdfBase64("nda-anchor")
  );
  const [documentLabel, setDocumentLabel] = useState<string>(
    "Original Template: sample_nda.pdf"
  );

  // Selected Mock PKI certificate scenario
  const [selectedCert, setSelectedCert] = useState<MockPkiCertProfile>(
    MOCK_PKI_CERT_PROFILES[0]
  );

  // Workflow Payloads
  const [preparePayload, setPreparePayload] = useState<EnvelopeRequestDto>(() =>
    createPrepareTemplate(buildSamplePdfBase64("nda-anchor"))
  );
  const [signDirectPayload, setSignDirectPayload] = useState<SignPassRequestDto>(
    () =>
      createSignDirectTemplate(
        buildSamplePdfBase64("nda-anchor"),
        MOCK_PKI_CERT_PROFILES[0]
      )
  );
  const [deferInitPayload, setDeferInitPayload] = useState<DeferInitRequestDto>(
    () =>
      createDeferInitTemplate(
        buildSamplePdfBase64("nda-anchor"),
        MOCK_PKI_CERT_PROFILES[0]
      )
  );
  const [deferCompletePayload, setDeferCompletePayload] =
    useState<DeferCompleteRequestDto>(() =>
      createDeferCompleteTemplate(
        buildSamplePdfBase64("nda-anchor"),
        "MEUCIQD8x...",
        MOCK_PKI_CERT_PROFILES[0]
      )
    );
  const [extendMode, setExtendMode] = useState<ExtendMode>("direct");
  const [extendPayload, setExtendPayload] = useState<ExtendRequestDto>(() =>
    createExtendTemplate(buildSamplePdfBase64("nda-anchor"))
  );
  const [extendDeferInitPayload, setExtendDeferInitPayload] =
    useState<ExtendDeferInitRequestDto>(() =>
      createExtendDeferInitTemplate(buildSamplePdfBase64("nda-anchor"))
    );
  const [extendDeferCompletePayload, setExtendDeferCompletePayload] =
    useState<ExtendDeferCompleteRequestDto>(() =>
      createExtendDeferCompleteTemplate(buildSamplePdfBase64("nda-anchor"))
    );
  const [verifyPayload, setVerifyPayload] = useState<VerifyRequestDto>(() =>
    createVerifyTemplate(buildSamplePdfBase64("nda-anchor"))
  );
  const [cocPayload, setCocPayload] = useState<GenerateCocRequestDto>(() =>
    createCocTemplate()
  );

  // Deferred Stepper & Verification States
  const [deferInitResult, setDeferInitResult] =
    useState<DeferInitResponseDto | null>(null);
  const [externalSignature, setExternalSignature] = useState<string | null>(null);
  const [extendDeferInitResult, setExtendDeferInitResult] =
    useState<DeferInitResponseDto | null>(null);
  const [externalTsaToken, setExternalTsaToken] = useState<string | null>(null);
  const [mockTsaProfile, setMockTsaProfile] = useState<string>("default");
  const [verificationResult, setVerificationResult] =
    useState<VerificationResponseDto | null>(null);

  // Code / JSON display toggles in the shared left pane
  const [language, setLanguage] = useState<SnippetLanguage>("curl");
  const [truncateBase64, setTruncateBase64] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  // Execution / Response telemetry
  const [loading, setLoading] = useState<boolean>(false);
  const [deferLoadingStep, setDeferLoadingStep] = useState<1 | 2 | 3 | null>(
    null
  );
  const [extendDeferLoadingStep, setExtendDeferLoadingStep] = useState<
    1 | 2 | 3 | null
  >(null);
  const [lastEndpoint, setLastEndpoint] = useState<string>("/v1/pades/prepare");
  const [lastSchema, setLastSchema] = useState<string>("EnvelopeRequestDto");
  const [responsePayload, setResponsePayload] = useState<unknown>(null);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  const currentScenario =
    SCENARIOS.find((s) => s.id === activeScenarioId) || SCENARIOS[0];
  const currentStepMeta = STEP_META[activeStep];

  // Derived Chained File Paths
  const cleanBaseName = originalFilename.replace(/\.pdf$/i, "");
  const step1SourcePath = `/storage/input/${originalFilename}`;
  const step1DestPath = `/storage/output/step1_prepared_${originalFilename}`;

  const step2SourcePath = step1DestPath;
  const step2DestPath =
    activeScenarioId === "deferred-signing"
      ? `/storage/output/step2_defer_${originalFilename}`
      : `/storage/output/step2_signed_${originalFilename}`;

  const step3SourcePath = step2DestPath;
  const step3InitDestPath = `/storage/output/step3_extend_init_${originalFilename}`;
  const step3DestPath = `/storage/output/step3_extended_${originalFilename}`;

  const step4SourcePath = step3DestPath;
  const cocDestPath = `/storage/output/coc_env_1001.pdf`;

  // Reset current scenario completely
  const handleResetScenario = () => {
    setCompletedSteps({});
    setCurrentPdfBase64(initialBase64);
    setDocumentLabel(`Original: ${originalFilename}`);
    setDeferInitResult(null);
    setExternalSignature(null);
    setExtendDeferInitResult(null);
    setExternalTsaToken(null);
    setVerificationResult(null);
    setResponsePayload(null);
    setStatusCode(null);
    setActiveStep(currentScenario.defaultStep);
    setLeftPaneTab("controls");
    const stepMeta = STEP_META[currentScenario.defaultStep];
    setLastEndpoint(stepMeta.endpoint);
    setLastSchema(stepMeta.schemaName);

    // Re-seed payloads
    setPreparePayload(createPrepareTemplate(initialBase64));
    setSignDirectPayload(createSignDirectTemplate(initialBase64, selectedCert));
    setDeferInitPayload(createDeferInitTemplate(initialBase64, selectedCert));
    setDeferCompletePayload(
      createDeferCompleteTemplate(initialBase64, "MEUCI...", selectedCert)
    );
    setExtendPayload(createExtendTemplate(initialBase64));
    setExtendDeferInitPayload(createExtendDeferInitTemplate(initialBase64));
    setExtendDeferCompletePayload(createExtendDeferCompleteTemplate(initialBase64));
    setVerifyPayload(createVerifyTemplate(initialBase64));
    setCocPayload(createCocTemplate());
  };

  const handleSelectScenario = (scenarioId: ScenarioId) => {
    const target = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
    setActiveScenarioId(scenarioId);
    setActiveStep(target.defaultStep);
    setLeftPaneTab("controls");
    setCompletedSteps({});
    setExtendDeferInitResult(null);
    setExternalTsaToken(null);
    const stepMeta = STEP_META[target.defaultStep];
    setLastEndpoint(stepMeta.endpoint);
    setLastSchema(stepMeta.schemaName);
    setResponsePayload(null);
    setStatusCode(null);
  };

  const handleSelectStep = (stepId: StepId) => {
    setActiveStep(stepId);
    setLeftPaneTab("controls");
    if (stepId === "extend" && extendMode === "deferred") {
      if (extendDeferInitResult) {
        setLastEndpoint("/v1/pades/extend-defer-complete");
        setLastSchema("ExtendDeferCompleteRequestDto");
      } else {
        setLastEndpoint("/v1/pades/extend-defer-init");
        setLastSchema("ExtendDeferInitRequestDto");
      }
      return;
    }
    const stepMeta = STEP_META[stepId];
    setLastEndpoint(stepMeta.endpoint);
    setLastSchema(stepMeta.schemaName);
  };

  const handleExtendModeChange = (nextMode: ExtendMode) => {
    setExtendMode(nextMode);
    if (nextMode === "direct") {
      setLastEndpoint("/v1/pades/extend-direct");
      setLastSchema("ExtendRequestDto");
    } else if (extendDeferInitResult) {
      setLastEndpoint("/v1/pades/extend-defer-complete");
      setLastSchema("ExtendDeferCompleteRequestDto");
    } else {
      setLastEndpoint("/v1/pades/extend-defer-init");
      setLastSchema("ExtendDeferInitRequestDto");
    }
  };

  // Propagate new PDF across downstream payloads
  const syncPdfAcrossPayloads = useCallback(
    (nextPdf: string, nextLabel: string) => {
      setCurrentPdfBase64(nextPdf);
      setDocumentLabel(nextLabel);

      setPreparePayload((prev) => ({
        ...prev,
        documents: [{ ...prev.documents[0], source: { base64: nextPdf } }],
      }));
      setSignDirectPayload((prev) => ({
        ...prev,
        documents: [{ ...prev.documents[0], source: { base64: nextPdf } }],
      }));
      setDeferInitPayload((prev) => ({
        ...prev,
        document: { ...prev.document, source: { base64: nextPdf } },
      }));
      setExtendPayload((prev) => ({
        ...prev,
        document: { ...prev.document, source: { base64: nextPdf } },
      }));
      setExtendDeferInitPayload((prev) => ({
        ...prev,
        document: { ...prev.document, source: { base64: nextPdf } },
      }));
      setVerifyPayload((prev) => ({
        ...prev,
        document: { ...prev.document, source: { base64: nextPdf } },
      }));
    },
    []
  );

  const handleSelectTemplate = (templateId: string) => {
    if (completedSteps[activeStep]) return;
    setSelectedTemplateId(templateId);
    const fname =
      templateId === "board-resolution"
        ? "board_resolution.pdf"
        : "sample_nda.pdf";
    setOriginalFilename(fname);
    const freshPdf = buildSamplePdfBase64(templateId);
    setInitialBase64(freshPdf);
    syncPdfAcrossPayloads(freshPdf, `Template: ${fname}`);
    setVerificationResult(null);
    setDeferInitResult(null);
    setExternalSignature(null);
    setExtendDeferInitResult(null);
    setExternalTsaToken(null);
    setCompletedSteps({});
  };

  const handleUploadPdf = (b64: string, filename: string) => {
    if (completedSteps[activeStep]) return;
    setOriginalFilename(filename);
    setInitialBase64(b64);
    syncPdfAcrossPayloads(b64, `Uploaded: ${filename}`);
    setVerificationResult(null);
    setDeferInitResult(null);
    setExternalSignature(null);
    setExtendDeferInitResult(null);
    setExternalTsaToken(null);
    setCompletedSteps({});
  };

  const handleSelectCert = (cert: MockPkiCertProfile) => {
    if (completedSteps["sign-direct"] || completedSteps["sign-defer"]) return;
    setSelectedCert(cert);
    setSignDirectPayload((prev) => {
      const doc = prev.documents[0];
      return {
        ...prev,
        documents: [
          {
            ...doc,
            security: {
              ...doc.security,
              keyStore: {
                path: cert.keystorePath,
                password: cert.keystorePassword,
                alias: cert.keystoreAlias,
              },
            },
          },
        ],
      };
    });
    setDeferInitPayload((prev) => ({
      ...prev,
      certificateChainBase64: cert.certificateChainBase64,
    }));
  };

  const handleUpdateFieldGeometry = (
    fieldIndex: number,
    geometry: FieldGeometry
  ) => {
    if (completedSteps[activeStep]) return;
    if (activeStep === "prepare") {
      const doc = preparePayload.documents[0];
      const fields = [...(doc.fields || [])];
      if (fields[fieldIndex]) {
        fields[fieldIndex] = {
          ...fields[fieldIndex],
          location: {
            ...fields[fieldIndex].location,
            ...geometry,
            textAnchor: undefined,
          },
        };
        setPreparePayload({
          ...preparePayload,
          documents: [{ ...doc, fields }],
        });
      }
    } else if (activeStep === "sign-direct") {
      const doc = signDirectPayload.documents[0];
      const fields = [...(doc.fields || [])];
      if (fields[fieldIndex]) {
        fields[fieldIndex] = {
          ...fields[fieldIndex],
          location: {
            ...fields[fieldIndex].location,
            ...geometry,
          },
        };
        setSignDirectPayload({
          ...signDirectPayload,
          documents: [{ ...doc, fields }],
        });
      }
    } else if (activeStep === "sign-defer") {
      const fields = [...(deferInitPayload.document.fields || [])];
      if (fields[fieldIndex]) {
        fields[fieldIndex] = {
          ...fields[fieldIndex],
          location: {
            ...fields[fieldIndex].location,
            ...geometry,
          },
        };
        setDeferInitPayload({
          ...deferInitPayload,
          document: { ...deferInitPayload.document, fields },
        });
      }
    }
  };

  const handlePickCoordinate = ({ x, y }: { x: number; y: number }) => {
    if (completedSteps[activeStep]) return;
    handleUpdateFieldGeometry(0, {
      x,
      y,
      width: 210,
      height: 68,
    });
  };

  const callAdesifyEndpoint = async (
    endpoint: string,
    schemaName: string,
    payload: unknown
  ) => {
    const t0 = performance.now();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (appKey) {
      headers["X-App-Key"] = appKey;
      headers["Authorization"] = `Bearer ${appKey}`;
    }

    const res = await fetch(`/api/adesify${endpoint}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const dt = Math.round(performance.now() - t0);
    const json = await res.json();

    setLastEndpoint(endpoint);
    setLastSchema(schemaName);
    setResponsePayload(json);
    setStatusCode(res.status);
    setDurationMs(dt);

    return { ok: res.ok, status: res.status, json };
  };

  const executePrepare = async () => {
    setLoading(true);
    try {
      // Ensure payload source & dest reflect originalFilename
      const prepPayloadWithPaths: EnvelopeRequestDto = {
        ...preparePayload,
        documents: [
          {
            ...preparePayload.documents[0],
            source: {
              ...preparePayload.documents[0].source,
              path: step1SourcePath,
            },
            destination: {
              ...preparePayload.documents[0].destination,
              path: step1DestPath,
            },
          },
        ],
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/prepare",
        "EnvelopeRequestDto",
        prepPayloadWithPaths
      );

      const outB64 =
        json?.data?.documents?.[0]?.destination?.base64 ||
        json?.data?.documents?.[0]?.base64;

      if (ok && outB64) {
        setCompletedSteps((prev) => ({ ...prev, prepare: true }));
        syncPdfAcrossPayloads(
          outB64,
          `Step 1 Prepared: step1_prepared_${originalFilename}`
        );

        // Auto-advance to next step in scenario
        if (activeScenarioId === "deferred-signing") {
          setActiveStep("sign-defer");
          setLastEndpoint(STEP_META["sign-defer"].endpoint);
          setLastSchema(STEP_META["sign-defer"].schemaName);
        } else {
          setActiveStep("sign-direct");
          setLastEndpoint(STEP_META["sign-direct"].endpoint);
          setLastSchema(STEP_META["sign-direct"].schemaName);
        }
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setLoading(false);
    }
  };

  const executeSignDirect = async () => {
    setLoading(true);
    try {
      const signPayloadWithPaths: SignPassRequestDto = {
        ...signDirectPayload,
        documents: [
          {
            ...signDirectPayload.documents[0],
            source: {
              ...signDirectPayload.documents[0].source,
              path: step2SourcePath,
            },
            destination: {
              ...signDirectPayload.documents[0].destination,
              path: step2DestPath,
            },
          },
        ],
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/sign-direct",
        "SignPassRequestDto",
        signPayloadWithPaths
      );

      const outB64 =
        json?.data?.documents?.[0]?.destination?.base64 ||
        json?.data?.documents?.[0]?.base64;

      if (ok && outB64) {
        setCompletedSteps((prev) => ({ ...prev, "sign-direct": true }));
        syncPdfAcrossPayloads(
          outB64,
          `Step 2 Signed: step2_signed_${originalFilename}`
        );

        // Auto-advance to step 3 extend
        setActiveStep("extend");
        setLastEndpoint(STEP_META["extend"].endpoint);
        setLastSchema(STEP_META["extend"].schemaName);
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setLoading(false);
    }
  };

  const executeDeferPhase1 = async () => {
    setDeferLoadingStep(1);
    try {
      const deferInitWithPaths: DeferInitRequestDto = {
        ...deferInitPayload,
        document: {
          ...deferInitPayload.document,
          source: {
            ...deferInitPayload.document.source,
            path: step2SourcePath,
          },
          destination: {
            ...deferInitPayload.document.destination,
            path: step2DestPath,
          },
        },
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/sign-defer-init",
        "DeferInitRequestDto",
        deferInitWithPaths
      );

      if (ok && json?.data) {
        setDeferInitResult(json.data);
        const placeholderB64 = json.data.destination?.base64 || currentPdfBase64;
        setCurrentPdfBase64(placeholderB64);
        setDocumentLabel(`Step 2 Defer Init: Hash computed`);
        setDeferCompletePayload((prev) => ({
          document: {
            ...prev.document,
            source: { base64: placeholderB64, path: step2DestPath },
            destination: { returnBase64: true, path: step2DestPath },
            certificateChainBase64: selectedCert.certificateChainBase64,
          },
        }));
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setDeferLoadingStep(null);
    }
  };

  const executeExternalHsmSign = async () => {
    if (!deferInitResult) return;
    setDeferLoadingStep(2);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/pki/sign-digest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          hash: deferInitResult.hash,
          certProfileId: selectedCert.id,
        }),
      });
      const dt = Math.round(performance.now() - t0);
      const json = await res.json();
      setLastEndpoint("/api/pki/sign-digest (adesify-mock-pki)");
      setLastSchema("RemoteHsmSignDigestDto");
      setResponsePayload(json);
      setStatusCode(res.status);
      setDurationMs(dt);

      if (res.ok && json.signatureBase64) {
        setExternalSignature(json.signatureBase64);
        setDeferCompletePayload((prev) => ({
          document: {
            ...prev.document,
            signatureBase64: json.signatureBase64,
            certificateChainBase64:
              json.certificateChainBase64 || selectedCert.certificateChainBase64,
          },
        }));
      } else if (!res.ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setDeferLoadingStep(null);
    }
  };

  const executeDeferPhase2 = async () => {
    setDeferLoadingStep(3);
    try {
      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/sign-defer-complete",
        "DeferCompleteRequestDto",
        deferCompletePayload
      );

      const outB64 =
        json?.data?.documents?.[0]?.destination?.base64 ||
        json?.data?.documents?.[0]?.base64;

      if (ok && outB64) {
        setCompletedSteps((prev) => ({ ...prev, "sign-defer": true }));
        syncPdfAcrossPayloads(
          outB64,
          `Step 2 Defer Signed: step2_defer_${originalFilename}`
        );

        // Auto-advance to extend
        setActiveStep("extend");
        setLastEndpoint(STEP_META["extend"].endpoint);
        setLastSchema(STEP_META["extend"].schemaName);
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setDeferLoadingStep(null);
    }
  };

  const executeExtend = async () => {
    setLoading(true);
    try {
      const extendWithPaths: ExtendRequestDto = {
        ...extendPayload,
        document: {
          ...extendPayload.document,
          source: {
            ...extendPayload.document.source,
            path: step3SourcePath,
          },
          destination: {
            ...extendPayload.document.destination,
            path: step3DestPath,
          },
        },
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/extend-direct",
        "ExtendRequestDto",
        extendWithPaths
      );

      const outB64 =
        json?.data?.documents?.[0]?.destination?.base64 ||
        json?.data?.documents?.[0]?.base64;

      if (ok && outB64) {
        setCompletedSteps((prev) => ({ ...prev, extend: true }));
        syncPdfAcrossPayloads(
          outB64,
          `Step 3 Extended: step3_extended_${originalFilename}`
        );

        // Auto-advance to verify
        setActiveStep("verify");
        setLastEndpoint(STEP_META["verify"].endpoint);
        setLastSchema(STEP_META["verify"].schemaName);
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setLoading(false);
    }
  };

  const executeExtendDeferPhase1 = async () => {
    setExtendDeferLoadingStep(1);
    try {
      const initWithPaths: ExtendDeferInitRequestDto = {
        ...extendDeferInitPayload,
        document: {
          ...extendDeferInitPayload.document,
          source: {
            ...extendDeferInitPayload.document.source,
            path: step3SourcePath,
          },
          destination: {
            ...extendDeferInitPayload.document.destination,
            path: step3InitDestPath,
          },
        },
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/extend-defer-init",
        "ExtendDeferInitRequestDto",
        initWithPaths
      );

      if (ok && json?.data) {
        const initData = json.data as DeferInitResponseDto;
        setExtendDeferInitResult(initData);
        const intermediatePath =
          initData.documentInitialized?.intermediatePdfPath || step3InitDestPath;
        const placeholderB64 =
          initData.destination?.base64 || currentPdfBase64;
        setCurrentPdfBase64(placeholderB64);
        setDocumentLabel(`Step 3 Extend Defer Init: DSS embedded & digest computed`);
        setExtendDeferCompletePayload((prev) => ({
          ...prev,
          document: {
            documentId:
              initData.documentInitialized?.documentId ||
              extendDeferInitPayload.document.documentId,
            source: {
              base64: placeholderB64,
              path: intermediatePath,
            },
            destination: {
              returnBase64: true,
              path: step3DestPath,
            },
          },
        }));
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setExtendDeferLoadingStep(null);
    }
  };

  const executeExtendExternalTsa = async () => {
    const hashBase64 =
      extendDeferInitResult?.documentInitialized?.payloadToSignBase64 ||
      extendDeferInitResult?.hash;
    if (!hashBase64) return;

    const hashAlgorithm =
      extendDeferInitResult?.documentInitialized?.algorithm ||
      extendDeferInitPayload.digestAlgorithm ||
      "SHA-256";

    setExtendDeferLoadingStep(2);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/pki/api/mock-timestamp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          hashBase64,
          hashAlgorithm,
          tsaProfile: mockTsaProfile || "default",
        }),
      });
      const dt = Math.round(performance.now() - t0);
      const json = await res.json();
      setLastEndpoint("/api/pki/api/mock-timestamp (adesify-mock-pki)");
      setLastSchema("MockTimestampRequestDto");
      setResponsePayload(json);
      setStatusCode(res.status);
      setDurationMs(dt);

      if (res.ok && json?.timestampTokenBase64) {
        setExternalTsaToken(json.timestampTokenBase64);
        setExtendDeferCompletePayload((prev) => ({
          ...prev,
          tsaTokenBase64: json.timestampTokenBase64,
        }));
      } else if (!res.ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setExtendDeferLoadingStep(null);
    }
  };

  const executeExtendDeferPhase2 = async () => {
    setExtendDeferLoadingStep(3);
    try {
      const intermediatePath =
        extendDeferInitResult?.documentInitialized?.intermediatePdfPath ||
        step3InitDestPath;
      const completeWithPaths: ExtendDeferCompleteRequestDto = {
        ...extendDeferCompletePayload,
        document: {
          ...extendDeferCompletePayload.document,
          source: {
            ...extendDeferCompletePayload.document.source,
            path: intermediatePath,
          },
          destination: {
            ...extendDeferCompletePayload.document.destination,
            path: step3DestPath,
          },
        },
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/extend-defer-complete",
        "ExtendDeferCompleteRequestDto",
        completeWithPaths
      );

      const outB64 =
        json?.data?.documents?.[0]?.destination?.base64 ||
        json?.data?.documents?.[0]?.base64;

      if (ok) {
        setCompletedSteps((prev) => ({ ...prev, extend: true }));
        if (outB64) {
          syncPdfAcrossPayloads(
            outB64,
            `Step 3 Deferred Extended: step3_extended_${originalFilename}`
          );
        } else {
          setDocumentLabel(
            `Step 3 Deferred Extended: step3_extended_${originalFilename}`
          );
        }

        // Auto-advance to verify
        setActiveStep("verify");
        setLastEndpoint(STEP_META["verify"].endpoint);
        setLastSchema(STEP_META["verify"].schemaName);
      } else {
        setLeftPaneTab("response");
      }
    } finally {
      setExtendDeferLoadingStep(null);
    }
  };

  const executeVerify = async () => {
    setLoading(true);
    try {
      const verifyWithPaths: VerifyRequestDto = {
        ...verifyPayload,
        document: {
          ...verifyPayload.document,
          source: {
            ...verifyPayload.document.source,
            path: step4SourcePath,
          },
        },
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/verify",
        "VerifyRequestDto",
        verifyWithPaths
      );

      if (ok && json?.data) {
        setCompletedSteps((prev) => ({ ...prev, verify: true }));
        setVerificationResult(json.data);
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setLoading(false);
    }
  };

  const executeCoc = async () => {
    setLoading(true);
    try {
      const cocWithPaths: GenerateCocRequestDto = {
        ...cocPayload,
        destination: {
          returnBase64: true,
          path: cocDestPath,
        },
      };

      const { ok, json } = await callAdesifyEndpoint(
        "/v1/pades/prepare-coc",
        "GenerateCocRequestDto",
        cocWithPaths
      );

      const outB64 =
        json?.data?.documents?.[0]?.destination?.base64 ||
        json?.data?.documents?.[0]?.base64;

      if (ok && outB64) {
        setCompletedSteps((prev) => ({ ...prev, coc: true }));
        setCurrentPdfBase64(outB64);
        setDocumentLabel(
          `Certificate of Completion: Envelope ${cocPayload.envelopeId}`
        );
      } else if (!ok) {
        setLeftPaneTab("response");
      }
    } finally {
      setLoading(false);
    }
  };

  // Determine active fields for visual preview on the PDF stage
  const getActivePreviewFields = (): FieldDto[] => {
    if (activeStep === "prepare") {
      return preparePayload.documents[0]?.fields || [];
    }
    if (activeStep === "sign-direct") {
      return signDirectPayload.documents[0]?.fields || [];
    }
    if (activeStep === "sign-defer") {
      return deferInitPayload.document?.fields || [];
    }
    return [];
  };

  // Determine current request payload for Request JSON & Code Gen tabs
  const getCurrentRequestPayload = (): unknown => {
    switch (activeStep) {
      case "prepare":
        return {
          ...preparePayload,
          documents: [
            {
              ...preparePayload.documents[0],
              source: {
                ...preparePayload.documents[0].source,
                path: step1SourcePath,
              },
              destination: {
                ...preparePayload.documents[0].destination,
                path: step1DestPath,
              },
            },
          ],
        };
      case "sign-direct":
        return {
          ...signDirectPayload,
          documents: [
            {
              ...signDirectPayload.documents[0],
              source: {
                ...signDirectPayload.documents[0].source,
                path: step2SourcePath,
              },
              destination: {
                ...signDirectPayload.documents[0].destination,
                path: step2DestPath,
              },
            },
          ],
        };
      case "sign-defer":
        return deferInitResult
          ? {
              ...deferCompletePayload,
              document: {
                ...deferCompletePayload.document,
                source: {
                  ...deferCompletePayload.document.source,
                  path: step2SourcePath,
                },
                destination: {
                  ...deferCompletePayload.document.destination,
                  path: step2DestPath,
                },
              },
            }
          : {
              ...deferInitPayload,
              document: {
                ...deferInitPayload.document,
                source: {
                  ...deferInitPayload.document.source,
                  path: step2SourcePath,
                },
                destination: {
                  ...deferInitPayload.document.destination,
                  path: step2DestPath,
                },
              },
            };
      case "extend":
        if (extendMode === "deferred") {
          const intermediatePath =
            extendDeferInitResult?.documentInitialized?.intermediatePdfPath ||
            step3InitDestPath;
          return extendDeferInitResult
            ? {
                ...extendDeferCompletePayload,
                document: {
                  ...extendDeferCompletePayload.document,
                  source: {
                    ...extendDeferCompletePayload.document.source,
                    path: intermediatePath,
                  },
                  destination: {
                    ...extendDeferCompletePayload.document.destination,
                    path: step3DestPath,
                  },
                },
              }
            : {
                ...extendDeferInitPayload,
                document: {
                  ...extendDeferInitPayload.document,
                  source: {
                    ...extendDeferInitPayload.document.source,
                    path: step3SourcePath,
                  },
                  destination: {
                    ...extendDeferInitPayload.document.destination,
                    path: step3InitDestPath,
                  },
                },
              };
        }
        return {
          ...extendPayload,
          document: {
            ...extendPayload.document,
            source: {
              ...extendPayload.document.source,
              path: step3SourcePath,
            },
            destination: {
              ...extendPayload.document.destination,
              path: step3DestPath,
            },
          },
        };
      case "verify":
        return {
          ...verifyPayload,
          document: {
            ...verifyPayload.document,
            source: {
              ...verifyPayload.document.source,
              path: step4SourcePath,
            },
          },
        };
      case "coc":
        return {
          ...cocPayload,
          destination: {
            ...cocPayload.destination,
            path: cocDestPath,
          },
        };
    }
  };

  const handleCopyJsonOrCode = () => {
    const reqPayload = getCurrentRequestPayload();
    let textToCopy = "";
    if (leftPaneTab === "request") {
      textToCopy = JSON.stringify(reqPayload, null, 2);
    } else if (leftPaneTab === "response") {
      textToCopy = JSON.stringify(responsePayload, null, 2);
    } else if (leftPaneTab === "code") {
      textToCopy = generateCodeSnippet(
        language,
        lastEndpoint || currentStepMeta.endpoint,
        "POST",
        reqPayload,
        appKey
      );
    }
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isSuccess = statusCode !== null && statusCode >= 200 && statusCode < 300;
  const isCurrentStepLocked = Boolean(completedSteps[activeStep]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F7F4] text-[#111318]">
      {/* Header with App Key Input & Health Modal */}
      <HeaderTelemetry appKey={appKey} onAppKeyChange={handleAppKeyChange} />

      {/* Scenario Selector Bar */}
      <div className="border-b border-[#E6E3DC] bg-white">
        <div className="mx-auto max-w-[1360px] space-y-3.5 px-5 py-4 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-[#111318]">
                Integration Scenarios
              </h2>
              <span className="text-xs text-[#8A847B]">
                Select a PAdES workflow to inspect payloads and execute live requests
              </span>
            </div>

            <button
              onClick={handleResetScenario}
              className="portal-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
              title="Reset document and unlock all steps for this scenario"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#57534E]" />
              Reset Scenario
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {SCENARIOS.map((scenario) => {
              const active = scenario.id === activeScenarioId;
              return (
                <button
                  key={scenario.id}
                  onClick={() => handleSelectScenario(scenario.id)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-[#111318] border-l-[3px] border-l-[#1D4ED8] bg-[#FAF9F6] text-[#111318] shadow-xs"
                      : "border-[#E6E3DC] bg-white text-[#57534E] hover:border-[#D3CEC4] hover:bg-[#FAF9F6]/60 hover:text-[#111318]"
                  }`}
                >
                  <div className="text-xs font-semibold leading-snug text-[#111318]">
                    {scenario.name}
                  </div>
                  <div className="mt-1 line-clamp-1 font-mono text-[10px] text-[#8A847B]">
                    {scenario.steps.map((s) => STEP_META[s].title).join(" → ")}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Stepper within selected scenario */}
          {currentScenario.steps.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto border-t border-[#EFECE6] pt-3">
              <span className="mr-1 shrink-0 font-mono text-[10px] font-medium uppercase tracking-wider text-[#8A847B]">
                Steps
              </span>
              {currentScenario.steps.map((stepId, idx) => {
                const step = STEP_META[stepId];
                const Icon = step.icon;
                const isStepActive = activeStep === stepId;
                const isStepDone = Boolean(completedSteps[stepId]);

                return (
                  <React.Fragment key={stepId}>
                    <button
                      onClick={() => handleSelectStep(stepId)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        isStepActive
                          ? "border-[#111318] bg-[#111318] text-white"
                          : isStepDone
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                          : "border-[#E6E3DC] bg-white text-[#57534E] hover:border-[#D3CEC4] hover:text-[#111318]"
                      }`}
                    >
                      {isStepDone ? (
                        <Lock className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Icon className="h-3.5 w-3.5" />
                      )}
                      <span>{step.title}</span>
                      {isStepDone && (
                        <span className="font-mono text-[9px] uppercase tracking-wider text-emerald-700">
                          done
                        </span>
                      )}
                    </button>
                    {idx < currentScenario.steps.length - 1 && (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#D3CEC4]" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2-Column Split Workbench */}
      <main className="mx-auto grid w-full max-w-[1360px] flex-1 grid-cols-1 items-start gap-6 px-5 py-6 sm:px-8 lg:grid-cols-12">
        {/* LEFT PANE (6 cols): Input Config + Request/Response JSON + Code Gen */}
        <section className="portal-surface flex flex-col overflow-hidden rounded-xl lg:col-span-6">
          {/* Endpoint & Status Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] bg-[#FAF9F6] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#111318] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                POST
              </span>
              <code className="font-mono text-xs font-semibold text-[#111318]">
                {lastEndpoint || currentStepMeta.endpoint}
              </code>
              <span className="hidden font-mono text-[10px] text-[#8A847B] sm:inline">
                · {lastSchema || currentStepMeta.schemaName}
              </span>
            </div>

            {statusCode !== null && (
              <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
                {isSuccess ? (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    HTTP {statusCode}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-medium text-rose-600">
                    <XCircle className="h-3.5 w-3.5" />
                    HTTP {statusCode}
                  </span>
                )}
                {durationMs !== null && (
                  <span className="inline-flex items-center gap-1 text-[#8A847B]">
                    <Clock className="h-3 w-3" />
                    {durationMs}ms
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Unified Tab Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] bg-white px-4 py-2">
            <div className="flex items-center rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-0.5 text-xs">
              <button
                onClick={() => setLeftPaneTab("controls")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  leftPaneTab === "controls"
                    ? "bg-[#111318] text-white"
                    : "text-[#57534E] hover:text-[#111318]"
                }`}
              >
                <Sliders className="h-3 w-3" />
                Configure
                {isCurrentStepLocked && (
                  <Lock className="ml-0.5 h-2.5 w-2.5 text-amber-400" />
                )}
              </button>

              <button
                onClick={() => setLeftPaneTab("request")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  leftPaneTab === "request"
                    ? "bg-[#111318] text-white"
                    : "text-[#57534E] hover:text-[#111318]"
                }`}
              >
                <FileJson className="h-3 w-3" />
                Request
              </button>

              <button
                onClick={() => setLeftPaneTab("response")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  leftPaneTab === "response"
                    ? "bg-[#111318] text-white"
                    : "text-[#57534E] hover:text-[#111318]"
                }`}
              >
                <Terminal className="h-3 w-3" />
                Response
                {statusCode !== null && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isSuccess ? "bg-emerald-500" : "bg-rose-500"
                    }`}
                  />
                )}
              </button>

              <button
                onClick={() => setLeftPaneTab("code")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  leftPaneTab === "code"
                    ? "bg-[#111318] text-white"
                    : "text-[#57534E] hover:text-[#111318]"
                }`}
              >
                <Code2 className="h-3 w-3" />
                Code
              </button>
            </div>

            {leftPaneTab !== "controls" && (
              <div className="flex items-center gap-2">
                {leftPaneTab === "code" ? (
                  <select
                    value={language}
                    onChange={(e) =>
                      setLanguage(e.target.value as SnippetLanguage)
                    }
                    className="portal-input rounded-md px-2 py-1 text-[11px]"
                  >
                    <option value="curl">cURL</option>
                    <option value="typescript">TypeScript (fetch)</option>
                    <option value="java">Java (HttpClient)</option>
                    <option value="python">Python (requests)</option>
                  </select>
                ) : (
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#57534E]">
                    <input
                      type="checkbox"
                      checked={truncateBase64}
                      onChange={(e) => setTruncateBase64(e.target.checked)}
                      className="accent-[#111318]"
                    />
                    Compact Base64
                  </label>
                )}

                <button
                  onClick={handleCopyJsonOrCode}
                  className="portal-btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Left Pane Body */}
          <div className="p-5">
            {leftPaneTab === "controls" && (
              <>
                {activeStep === "prepare" && (
                  <PrepareFlow
                    payload={preparePayload}
                    originalFilename={originalFilename}
                    sourcePath={step1SourcePath}
                    destPath={step1DestPath}
                    isLocked={isCurrentStepLocked}
                    selectedTemplateId={selectedTemplateId}
                    onSelectTemplate={handleSelectTemplate}
                    onUploadPdf={handleUploadPdf}
                    onChangePayload={setPreparePayload}
                    onExecute={executePrepare}
                    loading={loading}
                  />
                )}

                {activeStep === "sign-direct" && (
                  <SignDirectFlow
                    payload={signDirectPayload}
                    sourcePath={step2SourcePath}
                    destPath={step2DestPath}
                    isLocked={isCurrentStepLocked}
                    selectedCert={selectedCert}
                    onSelectCert={handleSelectCert}
                    onChangePayload={setSignDirectPayload}
                    onExecute={executeSignDirect}
                    loading={loading}
                  />
                )}

                {activeStep === "sign-defer" && (
                  <SignDeferFlow
                    initPayload={deferInitPayload}
                    completePayload={deferCompletePayload}
                    initResult={deferInitResult}
                    externalSignature={externalSignature}
                    sourcePath={step2SourcePath}
                    destPath={step2DestPath}
                    isLocked={isCurrentStepLocked}
                    selectedCert={selectedCert}
                    onSelectCert={handleSelectCert}
                    onChangeInitPayload={setDeferInitPayload}
                    onChangeCompletePayload={setDeferCompletePayload}
                    onRunPhase1Init={executeDeferPhase1}
                    onRunExternalHsmSign={executeExternalHsmSign}
                    onRunPhase2Complete={executeDeferPhase2}
                    loadingStep={deferLoadingStep}
                  />
                )}

                {activeStep === "extend" && (
                  <ExtendFlow
                    mode={extendMode}
                    onChangeMode={handleExtendModeChange}
                    payload={extendPayload}
                    onChangePayload={setExtendPayload}
                    onExecute={executeExtend}
                    loading={loading}
                    deferInitPayload={extendDeferInitPayload}
                    deferCompletePayload={extendDeferCompletePayload}
                    deferInitResult={extendDeferInitResult}
                    externalTsaToken={externalTsaToken}
                    mockTsaProfile={mockTsaProfile}
                    onChangeMockTsaProfile={setMockTsaProfile}
                    onChangeDeferInitPayload={setExtendDeferInitPayload}
                    onChangeDeferCompletePayload={setExtendDeferCompletePayload}
                    onRunDeferPhase1Init={executeExtendDeferPhase1}
                    onRunExternalTsa={executeExtendExternalTsa}
                    onRunDeferPhase2Complete={executeExtendDeferPhase2}
                    deferLoadingStep={extendDeferLoadingStep}
                    sourcePath={step3SourcePath}
                    initDestPath={step3InitDestPath}
                    destPath={step3DestPath}
                    isLocked={isCurrentStepLocked}
                  />
                )}

                {activeStep === "verify" && (
                  <VerifyFlow
                    payload={verifyPayload}
                    sourcePath={step4SourcePath}
                    isLocked={isCurrentStepLocked}
                    verificationResult={verificationResult}
                    onChangePayload={setVerifyPayload}
                    onExecute={executeVerify}
                    loading={loading}
                  />
                )}

                {activeStep === "coc" && (
                  <CocFlow
                    payload={cocPayload}
                    destPath={cocDestPath}
                    isLocked={isCurrentStepLocked}
                    onChangePayload={setCocPayload}
                    onExecute={executeCoc}
                    loading={loading}
                  />
                )}
              </>
            )}

            {leftPaneTab === "request" && (
              <pre className="code-surface max-h-[600px] overflow-auto whitespace-pre-wrap break-all rounded-lg p-4 font-mono text-xs leading-relaxed">
                {formatPayloadForDisplay(
                  getCurrentRequestPayload(),
                  truncateBase64
                )}
              </pre>
            )}

            {leftPaneTab === "response" && (
              <pre
                className={`code-surface max-h-[600px] overflow-auto whitespace-pre-wrap break-all rounded-lg p-4 font-mono text-xs leading-relaxed ${
                  isSuccess || statusCode === null
                    ? "text-emerald-300"
                    : "text-rose-300"
                }`}
              >
                {responsePayload
                  ? formatPayloadForDisplay(responsePayload, truncateBase64)
                  : "// Execute the request from the 'Configure' tab to inspect the live response from adesify-pades."}
              </pre>
            )}

            {leftPaneTab === "code" && (
              <pre className="code-surface max-h-[600px] overflow-auto whitespace-pre-wrap break-all rounded-lg p-4 font-mono text-xs leading-relaxed text-sky-200">
                {generateCodeSnippet(
                  language,
                  lastEndpoint || currentStepMeta.endpoint,
                  "POST",
                  getCurrentRequestPayload(),
                  appKey
                )}
              </pre>
            )}
          </div>
        </section>

        {/* RIGHT PANE (6 cols): Interactive Document Stage */}
        <section className="lg:col-span-6">
          <PdfStage
            pdfBase64={currentPdfBase64}
            documentLabel={documentLabel}
            selectedTemplateId={selectedTemplateId}
            onSelectTemplate={handleSelectTemplate}
            onUploadPdf={handleUploadPdf}
            activeFields={getActivePreviewFields()}
            diagnosticFields={verificationResult?.diagnostics?.fields || []}
            onPickCoordinate={handlePickCoordinate}
            onUpdateFieldGeometry={handleUpdateFieldGeometry}
          />
        </section>
      </main>
    </div>
  );
}
