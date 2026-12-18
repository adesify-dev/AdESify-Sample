import {
  DeferCompleteRequestDto,
  DeferInitRequestDto,
  EnvelopeRequestDto,
  ExtendDeferCompleteRequestDto,
  ExtendDeferInitRequestDto,
  ExtendRequestDto,
  GenerateCocRequestDto,
  MockPkiCertProfile,
  SignPassRequestDto,
  VerifyRequestDto,
} from "./adesify-types";
import { utf8ToBase64 } from "./sample-pdf-generator";

/**
 * Sample SVG seal encoded as Base64 Data URI for signature appearance `images[].value`
 */
export const SAMPLE_SEAL_SVG_BASE64 =
  "data:image/svg+xml;base64," +
  utf8ToBase64(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <circle cx="60" cy="60" r="54" fill="none" stroke="#1E3A8A" stroke-width="4" stroke-dasharray="6 3"/>
      <circle cx="60" cy="60" r="44" fill="none" stroke="#2563EB" stroke-width="2"/>
      <text x="60" y="52" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#1E3A8A">ADESIFY PKI</text>
      <text x="60" y="68" text-anchor="middle" font-family="Arial, sans-serif" font-size="9" fill="#2563EB">VERIFIED SEAL</text>
      <text x="60" y="82" text-anchor="middle" font-family="Arial, sans-serif" font-size="7" fill="#475569">ETSI EN 319 142</text>
    </svg>`
  );

/**
 * Certificate profiles provisioned by `adesify-mock-pki` container
 */
export const MOCK_PKI_CERT_PROFILES: MockPkiCertProfile[] = [
  {
    id: "valid",
    label: "Valid Signer (Alice Tan — Good OCSP/CRL)",
    commonName: "Alice Tan (VP Legal)",
    subjectDn: "CN=Alice Tan (VP Legal), OU=Legal & Compliance, O=Acme Corp, C=SG",
    issuerDn: "CN=AdESify Mock Issuing CA G1, O=AdESify Mock PKI, C=SG",
    keystorePath: "/storage/certs/valid-signer.p12",
    keystorePassword: "changeit",
    keystoreAlias: "signer-valid",
    status: "VALID",
    description:
      "Active X.509 signing certificate issued by adesify-mock-pki with GOOD OCSP status at http://adesify-mock-pki:8081/ocsp.",
    expectedOutcome: "HTTP 200 OK — Signature applied & chain trusted.",
    certificateChainBase64: [
      "MIIDCTCCAfGgAwIBAgIJAJValidLeafCert0001MA0GCSqGSIb3DQEBCwUAMCAxHjAcBgNVBAMMFUFkRVNpZnkgTW9jayBJc3N1aW5nIENB",
      "MIIDCTCCAfGgAwIBAgIJAJMockRootCACert0001MA0GCSqGSIb3DQEBCwUAMCAxHjAcBgNVBAMMFUFkRVNpZnkgTW9jayBSb290IENB",
    ],
  },
  {
    id: "seal",
    label: "Corporate Organizational Seal (eSeal)",
    commonName: "Acme Corp Official eSeal",
    subjectDn: "CN=Acme Corp Official eSeal, OU=Treasury Operations, O=Acme Corp, C=SG",
    issuerDn: "CN=AdESify Mock Issuing CA G1, O=AdESify Mock PKI, C=SG",
    keystorePath: "/storage/certs/company-seal.p12",
    keystorePassword: "changeit",
    keystoreAlias: "company-seal",
    status: "VALID",
    description:
      "Organizational server-side seal certificate for automated batch sealing and DocMDP locking.",
    expectedOutcome: "HTTP 200 OK — Organizational PAdES seal applied.",
    certificateChainBase64: [
      "MIIDCTCCAfGgAwIBAgIJAJValidSealCert0002MA0GCSqGSIb3DQEBCwUAMCAxHjAcBgNVBAMMFUFkRVNpZnkgTW9jayBJc3N1aW5nIENB",
    ],
  },
  {
    id: "revoked",
    label: "Revoked Signer (OCSP Status: REVOKED)",
    commonName: "Mallory Lim (Revoked Key)",
    subjectDn: "CN=Mallory Lim (Revoked Key), OU=Operations, O=Acme Corp, C=SG",
    issuerDn: "CN=AdESify Mock Issuing CA G1, O=AdESify Mock PKI, C=SG",
    keystorePath: "/storage/certs/revoked-signer.p12",
    keystorePassword: "changeit",
    keystoreAlias: "signer-revoked",
    status: "REVOKED",
    description:
      "Certificate marked as REVOKED (compromised key) in adesify-mock-pki OCSP & CRL responders.",
    expectedOutcome:
      "HTTP 400 Bad Request — Rejected immediately by AdESify real-time AIA (OCSP) / CRLDP check.",
    certificateChainBase64: [
      "MIIDCTCCAfGgAwIBAgIJAJRevokedLeafCert03MA0GCSqGSIb3DQEBCwUAMCAxHjAcBgNVBAMMFUFkRVNpZnkgTW9jayBJc3N1aW5nIENB",
    ],
  },
  {
    id: "expired",
    label: "Expired Signer (notAfter in Past)",
    commonName: "David Wong (Expired 2024)",
    subjectDn: "CN=David Wong (Expired 2024), OU=Finance, O=Acme Corp, C=SG",
    issuerDn: "CN=AdESify Mock Issuing CA G1, O=AdESify Mock PKI, C=SG",
    keystorePath: "/storage/certs/expired-signer.p12",
    keystorePassword: "changeit",
    keystoreAlias: "signer-expired",
    status: "EXPIRED",
    description:
      "Certificate whose X.509 validity period (notAfter) has already elapsed.",
    expectedOutcome:
      "HTTP 400 Bad Request — Rejected during Engine TrustStore validity period check.",
    certificateChainBase64: [
      "MIIDCTCCAfGgAwIBAgIJAJExpiredLeafCert04MA0GCSqGSIb3DQEBCwUAMCAxHjAcBgNVBAMMFUFkRVNpZnkgTW9jayBJc3N1aW5nIENB",
    ],
  },
];

export function createPrepareTemplate(pdfBase64: string): EnvelopeRequestDto {
  return {
    testMode: false,
    envelope: {
      envelopeId: "env-1001",
    },
    documents: [
      {
        documentId: "doc-nda-01",
        source: {
          base64: pdfBase64,
        },
        destination: {
          returnBase64: true,
        },
        fields: [
          {
            fieldId: "sig_signer1",
            type: "signature",
            readOnly: false,
            location: {
              page: 1,
              x: 72,
              y: 160,
              width: 210,
              height: 68,
              textAnchor: {
                searchPattern: "{{SIGNATURE_1}}",
                occurrence: 1,
                offsetX: 0,
                offsetY: -10,
              },
            },
          },
          {
            fieldId: "txt_signer_title",
            type: "text",
            readOnly: false,
            value: "VP of Legal & Compliance",
            label: {
              text: "Title:",
              position: "LEFT",
              gap: 6,
              style: {
                fontProfile: "standard",
                fontSize: "9",
                color: "#334155",
              },
            },
            location: {
              page: 1,
              x: 72,
              y: 135,
              width: 210,
              height: 20,
            },
          },
        ],
      },
    ],
  };
}

export function createSignDirectTemplate(
  pdfBase64: string,
  certProfile: MockPkiCertProfile = MOCK_PKI_CERT_PROFILES[0]
): SignPassRequestDto {
  return {
    testMode: false,
    envelope: {
      envelopeId: "env-1001",
    },
    documents: [
      {
        documentId: "doc-nda-01",
        source: {
          base64: pdfBase64,
        },
        destination: {
          returnBase64: true,
        },
        security: {
          padesProfile: "pades_b_t",
          tsaProfile: "test",
          keyStore: {
            path: certProfile.keystorePath,
            password: certProfile.keystorePassword,
            alias: certProfile.keystoreAlias,
          },
        },
        permissions: {
          mdpPermission: "FORM_FILLING",
        },
        fields: [
          {
            fieldId: "sig_signer1",
            type: "signature",
            location: {
              page: 1,
              x: 72,
              y: 160,
              width: 210,
              height: 68,
            },
            appearance: {
              name: certProfile.commonName,
              title: "VP of Legal",
              reason: "I approve this Mutual NDA & MSA",
              location: "Singapore",
              contactInfo: "legal@acme.example.com",
              boxStyle: {
                borderWidth: 1.0,
                borderColor: "#1E3A8A",
                backgroundColor: "#F8FAFC",
                borderRadius: 4.0,
              },
              images: [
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
              ],
              texts: [
                {
                  value:
                    "Digitally signed by {{cert:cn}}\nDate: {{date:yyyy-MM-dd HH:mm:ss}}\nProfile: ETSI PAdES",
                  style: {
                    fontProfile: "standard",
                    fontSize: "9",
                    color: "#1E3A8A",
                  },
                  alignment: {
                    horizontal: "left",
                    vertical: "center",
                    offsetX: 8,
                    offsetY: 0,
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

export function createDeferInitTemplate(
  pdfBase64: string,
  certProfile: MockPkiCertProfile = MOCK_PKI_CERT_PROFILES[0]
): DeferInitRequestDto {
  return {
    digestAlgorithm: "SHA256",
    certificateChainBase64: certProfile.certificateChainBase64,
    document: {
      documentId: "defer-doc-01",
      source: {
        base64: pdfBase64,
      },
      destination: {
        returnBase64: true,
      },
      fields: [
        {
          fieldId: "sig_remote_hsm_1",
          type: "signature",
          location: {
            page: 1,
            x: 310,
            y: 160,
            width: 210,
            height: 68,
          },
          appearance: {
            reason: "Signed via Remote Cloud HSM (2-Phase Deferred)",
            location: "Singapore HSM Cluster",
            boxStyle: {
              borderWidth: 1.0,
              borderColor: "#4338CA",
              backgroundColor: "#EEF2FF",
              borderRadius: 4.0,
            },
            texts: [
              {
                value:
                  "Remote HSM Signer: {{cert:cn}}\nTimestamp: {{date:yyyy-MM-dd HH:mm:ss}}",
                style: {
                  fontProfile: "standard",
                  fontSize: "9",
                  color: "#3730A3",
                },
                alignment: {
                  horizontal: "left",
                  vertical: "center",
                  offsetX: 8,
                  offsetY: 0,
                },
              },
            ],
          },
        },
      ],
    },
  };
}

export function createDeferCompleteTemplate(
  preparedPdfBase64: string,
  signatureBase64: string,
  certProfile: MockPkiCertProfile = MOCK_PKI_CERT_PROFILES[0]
): DeferCompleteRequestDto {
  return {
    document: {
      documentId: "defer-doc-01",
      source: {
        base64: preparedPdfBase64,
      },
      destination: {
        returnBase64: true,
      },
      signatureBase64,
      certificateChainBase64: certProfile.certificateChainBase64,
      tsaProfile: "test",
    },
  };
}

export function createExtendTemplate(signedPdfBase64: string): ExtendRequestDto {
  return {
    document: {
      documentId: "doc-nda-01",
      source: {
        base64: signedPdfBase64,
      },
      destination: {
        returnBase64: true,
      },
    },
    targetLevel: "B-LTA",
    revocationStrategy: "OCSP_CRL",
    tsaProfile: "test",
  };
}

export function createExtendDeferInitTemplate(
  signedPdfBase64: string
): ExtendDeferInitRequestDto {
  return {
    document: {
      documentId: "doc-nda-01",
      source: {
        base64: signedPdfBase64,
      },
      destination: {
        returnBase64: true,
      },
    },
    revocationStrategy: "OCSP_CRL",
    digestAlgorithm: "SHA-256",
  };
}

export function createExtendDeferCompleteTemplate(
  intermediatePdfBase64: string,
  tsaTokenBase64: string = ""
): ExtendDeferCompleteRequestDto {
  return {
    document: {
      documentId: "doc-nda-01",
      source: {
        base64: intermediatePdfBase64,
      },
      destination: {
        returnBase64: true,
      },
    },
    tsaTokenBase64,
  };
}

export function createVerifyTemplate(pdfBase64: string): VerifyRequestDto {
  return {
    document: {
      documentId: "doc-nda-01",
      source: {
        base64: pdfBase64,
      },
    },
    diagnostics: {
      includeFields: true,
    },
  };
}

export function createCocTemplate(): GenerateCocRequestDto {
  return {
    envelopeId: "env-1001",
    transactionId: "tx-9948102-adesify",
    subject: "Mutual Non-Disclosure & Master Services Agreement (MSA-2026)",
    docMdpLevel: 2,
    destination: {
      returnBase64: true,
    },
    participants: [
      {
        name: "Alice Tan (VP Legal)",
        email: "alice.tan@acme.example.com",
        role: "Primary Signer (Direct PKCS#12)",
        status: "COMPLETED",
      },
      {
        name: "Bob Lim (Treasury HSM)",
        email: "bob.lim@partner.example.com",
        role: "Counter-Signer (Deferred HSM)",
        status: "COMPLETED",
      },
    ],
    recipients: [
      {
        name: "Corporate Legal Archive",
        email: "archive@acme.example.com",
        role: "Compliance Observer",
        status: "DELIVERED",
      },
    ],
    auditLogs: [
      {
        timestamp: "2026-11-13T14:20:00Z",
        event: "ENVELOPE_PREPARED",
        participantName: "Alice Tan (VP Legal)",
        actorName: "AdESify Engine (/v1/pades/prepare)",
        sessionContext: {
          ipAddress: "203.0.113.42",
          device: "Chrome 132 / Windows 11",
          authMethod: "OAUTH2_OIDC",
        },
        customDetails: [
          "Allocated AcroForm fields sig_signer1 and txt_signer_title via {{SIGNATURE_1}} anchor",
        ],
      },
      {
        timestamp: "2026-11-13T14:22:15Z",
        event: "DIRECT_SIGNATURE_APPLIED",
        participantName: "Alice Tan (VP Legal)",
        actorName: "AdESify Engine (/v1/pades/sign-direct)",
        sessionContext: {
          ipAddress: "203.0.113.42",
          device: "Chrome 132 / Windows 11",
          authMethod: "PKCS12_KEYSTORE + OCSP_AIA",
        },
        customDetails: [
          "Signed with profile pades_b_t and TSA profile 'test'",
          "Real-time AIA (OCSP) check passed via adesify-mock-pki",
        ],
      },
      {
        timestamp: "2026-11-13T14:25:40Z",
        event: "LTV_ARCHIVAL_EXTENDED",
        participantName: "Bob Lim (Treasury HSM)",
        actorName: "AdESify Engine (/v1/pades/extend-direct)",
        sessionContext: {
          ipAddress: "198.51.100.18",
          device: "Remote Cloud HSM / CSC API v2",
          authMethod: "MTLS_HSM_TOKEN",
        },
        customDetails: [
          "Extended signature validation to PAdES-B-LTA",
          "Embedded OCSP & CRL tokens into PDF Document Security Store (DSS) dictionary",
        ],
      },
    ],
  };
}

