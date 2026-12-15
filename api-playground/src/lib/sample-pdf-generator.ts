/**
 * Generates real, valid PDF 1.4 documents in pure TypeScript (zero Node Buffer or native dependencies).
 * Works identically in browser client components and Node.js SSR.
 * Includes embedded text anchor tags like `{{SIGNATURE_1}}` so `adesify-pades` can locate them
 * during `/v1/pades/prepare` and `/v1/pades/sign-direct`.
 */

export interface SampleDocumentTemplate {
  id: string;
  name: string;
  filename: string;
  storagePath: string;
  description: string;
  anchors: string[];
  defaultCoordinates: {
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export const SAMPLE_TEMPLATES: SampleDocumentTemplate[] = [
  {
    id: "nda-anchor",
    name: "Mutual NDA & Master Services Agreement (MSA-2026)",
    filename: "sample_nda.pdf",
    storagePath: "/storage/input/sample_nda.pdf",
    description:
      "Standard corporate agreement containing {{SIGNATURE_1}} and {{SIGNATURE_2}} text anchors for automated field placement.",
    anchors: ["{{SIGNATURE_1}}", "{{SIGNATURE_2}}"],
    defaultCoordinates: {
      page: 1,
      x: 72,
      y: 160,
      width: 210,
      height: 68,
    },
  },
  {
    id: "board-resolution",
    name: "Board Resolution — Treasury & Signatory Approval",
    filename: "board_resolution.pdf",
    storagePath: "/storage/input/board_resolution.pdf",
    description:
      "Multi-party M-of-N quorum signing document designed for testing Direct + Deferred HSM co-signing and B-LTA archival extension.",
    anchors: ["{{SIGNATURE_1}}"],
    defaultCoordinates: {
      page: 1,
      x: 310,
      y: 160,
      width: 210,
      height: 68,
    },
  },
];

function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export interface PdfOverlayBox {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  subtitle?: string;
  meta?: string;
  borderColorRgb?: [number, number, number];
  fillColorRgb?: [number, number, number];
}

/**
 * Builds a valid single-page PDF 1.4 binary encoded as Base64.
 * Supports optional visual signature/field overlays for instant preview.
 */
export function buildSamplePdfBase64(
  templateId: string = "nda-anchor",
  overlays: PdfOverlayBox[] = [],
  bannerText?: string
): string {
  const isBoard = templateId === "board-resolution";
  const docTitle = isBoard
    ? "BOARD OF DIRECTORS RESOLUTION - AUTHORIZED SIGNATORY"
    : "MUTUAL NON-DISCLOSURE & MASTER SERVICES AGREEMENT";
  const docRef = isBoard
    ? "REF: BR-2026-0892 | QUORUM: 2-OF-2"
    : "REF: MSA-2026-1001 | CLASSIFICATION: CONFIDENTIAL";

  const streamLines: string[] = [];

  // Header bar
  streamLines.push("0.09 0.16 0.33 rg");
  streamLines.push("50 740 495 55 re f");

  // Header text
  streamLines.push("BT");
  streamLines.push("/F2 13 Tf");
  streamLines.push("1 1 1 rg");
  streamLines.push(`65 770 Td (${escapePdfText(docTitle)}) Tj`);
  streamLines.push("/F1 9 Tf");
  streamLines.push("0.82 0.88 0.98 rg");
  streamLines.push(`0 -18 Td (${escapePdfText(docRef)}) Tj`);
  streamLines.push("ET");

  if (bannerText) {
    streamLines.push("0.93 0.98 0.95 rg");
    streamLines.push("0.13 0.65 0.38 RG");
    streamLines.push("1 w");
    streamLines.push("50 706 495 24 re B");
    streamLines.push("BT");
    streamLines.push("/F2 9 Tf");
    streamLines.push("0.08 0.45 0.25 rg");
    streamLines.push(`62 715 Td (${escapePdfText(bannerText)}) Tj`);
    streamLines.push("ET");
  }

  // Body paragraphs
  const bodyLines = isBoard
    ? [
        "1. PURPOSE OF RESOLUTION",
        "   The Board of Directors hereby authorizes the execution of institutional digital signatures",
        "   compliant with ETSI EN 319 142 (PAdES) standards using the AdESify PAdES Engine.",
        "",
        "2. CRYPTOGRAPHIC & TRUST REQUIREMENTS",
        "   a) All signatures must be validated against the Engine TrustStore via real-time AIA (OCSP)",
        "      with automatic fallback to CRLDP (CRL) provided by adesify-mock-pki.",
        "   b) Long-Term Validation (PAdES-B-LT / PAdES-B-LTA) shall embed revocation responses into",
        "      the PDF Document Security Store (DSS) dictionary accompanied by an RFC 3161 timestamp.",
        "",
        "3. REMOTE HSM / DEFERRED SIGNING AUTHORIZATION",
        "   External hardware security modules (HSM) and CSC-compliant remote signers may sign the",
        "   SHA-256 byte-range digest computed via /v1/pades/sign-defer-init and inject via",
        "   /v1/pades/sign-defer-complete.",
      ]
    : [
        "1. CONFIDENTIALITY & ELECTRONIC EXECUTION",
        "   This Mutual Non-Disclosure Agreement is entered into by and between the undersigned parties.",
        "   Both parties expressly agree that electronic signatures conforming to ETSI PAdES profiles",
        "   (pades_b_b, pades_b_t, pades_b_lt, pades_b_lta) carry full legal effect.",
        "",
        "2. DOCUMENT INTEGRITY & PERMISSIONS (DocMDP)",
        "   Upon execution via /v1/pades/sign-direct or /v1/pades/sign-defer-complete, the document",
        "   byte-range digest is cryptographically sealed. Subsequent modifications are controlled by",
        "   the configured DocMDP permission level (NO_CHANGES or FORM_FILLING).",
        "",
        "3. DYNAMIC CERTIFICATE ATTRIBUTES",
        "   The signer Common Name ({{cert:cn}}) and execution timestamp ({{date:yyyy-MM-dd HH:mm:ss}})",
        "   are dynamically extracted from the X.509 certificate issued by adesify-mock-pki.",
      ];

  streamLines.push("BT");
  streamLines.push("/F1 10 Tf");
  streamLines.push("0.15 0.18 0.24 rg");
  streamLines.push("60 675 Td");
  streamLines.push("16 TL");
  for (const line of bodyLines) {
    streamLines.push(`(${escapePdfText(line)}) '`);
  }
  streamLines.push("ET");

  // Signature Anchor Section Box
  streamLines.push("0.96 0.97 0.99 rg");
  streamLines.push("0.82 0.85 0.90 RG");
  streamLines.push("0.8 w");
  streamLines.push("50 130 495 165 re B");

  streamLines.push("BT");
  streamLines.push("/F2 10 Tf");
  streamLines.push("0.15 0.22 0.38 rg");
  streamLines.push("65 275 Td (EXECUTION & DIGITAL SIGNATURE BLOCKS) Tj");
  streamLines.push("/F1 8.5 Tf");
  streamLines.push("0.40 0.45 0.55 rg");
  streamLines.push("0 -16 Td (Primary Signer Anchor Tag:) Tj");
  streamLines.push("240 0 Td (Counter-Signer / Remote HSM Anchor Tag:) Tj");
  streamLines.push("ET");

  // Anchor placeholders in PDF text stream so AdESify textAnchor searchPattern finds them
  streamLines.push("BT");
  streamLines.push("/F1 9 Tf");
  streamLines.push("0.55 0.60 0.68 rg");
  streamLines.push("72 200 Td ({{SIGNATURE_1}}) Tj");
  streamLines.push("240 0 Td ({{SIGNATURE_2}}) Tj");
  streamLines.push("ET");

  // Render any active visual overlays (prepared fields or applied signatures)
  for (const box of overlays) {
    const [rFill, gFill, bFill] = box.fillColorRgb || [0.95, 0.97, 1.0];
    const [rStroke, gStroke, bStroke] = box.borderColorRgb || [0.12, 0.23, 0.54];
    streamLines.push(`${rFill} ${gFill} ${bFill} rg`);
    streamLines.push(`${rStroke} ${gStroke} ${bStroke} RG`);
    streamLines.push("1.2 w");
    streamLines.push(`${box.x} ${box.y} ${box.width} ${box.height} re B`);

    streamLines.push("BT");
    streamLines.push("/F2 8.5 Tf");
    streamLines.push(`${rStroke} ${gStroke} ${bStroke} rg`);
    streamLines.push(
      `${box.x + 8} ${box.y + box.height - 16} Td (${escapePdfText(box.title)}) Tj`
    );
    if (box.subtitle) {
      streamLines.push("/F1 7.5 Tf");
      streamLines.push(`0 -13 Td (${escapePdfText(box.subtitle)}) Tj`);
    }
    if (box.meta) {
      streamLines.push("/F1 7 Tf");
      streamLines.push("0.30 0.35 0.45 rg");
      streamLines.push(`0 -12 Td (${escapePdfText(box.meta)}) Tj`);
    }
    streamLines.push("ET");
  }

  // Footer
  streamLines.push("BT");
  streamLines.push("/F1 8 Tf");
  streamLines.push("0.50 0.55 0.62 rg");
  streamLines.push(
    "50 45 Td (Generated by AdESify Developer Showcase | ETSI EN 319 142 PAdES Reference Document | Page 1 of 1) Tj"
  );
  streamLines.push("ET");

  const contentStream = streamLines.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${utf8ByteLength(contentStream)} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(utf8ByteLength(pdf));
    pdf += obj;
  }

  const xrefOffset = utf8ByteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return utf8ToBase64(pdf);
}
