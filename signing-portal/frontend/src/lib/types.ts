export type FieldKind =
  | 'SIGNATURE'
  | 'CFR_PART_21_SIGNATURE'
  | 'TEXT'
  | 'IMAGE'
  | 'CHECKBOX'
  | 'RADIO'
  | 'DROPDOWN';

export interface MockSignerProfile {
  id: string;
  displayName: string;
  certCn: string;
  keyType: string;
  email: string;
  p12Filename: string;
  color: string;
  description: string;
}

export interface HealthStatus {
  portal: string;
  tsaProfile: string;
  engine: {
    up: boolean;
    ready: boolean;
    status: number;
    error?: string;
  };
  mockPki: {
    up: boolean;
    status: number;
    error?: string;
  };
}

export interface EnvelopeDocument {
  id: string;
  envelopeId: string;
  docOrder: number;
  filename: string;
  pageCount: number;
  hasSourcePassword: boolean;
  hasDestPassword: boolean;
  sourcePath: string;
  currentPath: string;
  revision: number;
  padesLevel: string;
  sha256Hex: string;
}

export interface EnvelopeSigner {
  id: string;
  envelopeId: string;
  mockPkiId: string;
  displayName: string;
  certCn: string;
  keyType: string;
  email: string;
  signingOrder: number;
  color: string;
  status: 'PENDING' | 'SIGNED' | 'SKIPPED';
  signedAt?: string;
}

export interface SigningStep {
  signingOrder: number;
  quorumRequired: number;
  totalSigners: number;
  signedCount: number;
  skippedCount: number;
  status: 'PENDING' | 'ACTIVE' | 'SATISFIED';
}

export interface FieldOptionConfig {
  label: string;
  value: string;
  page?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface FieldConfig {
  placeholder?: string;
  wrap?: boolean;
  maxLine?: number;
  fontSize?: string;
  fontProfile?: string;
  color?: string;
  removeBackground?: boolean;
  labelText?: string;
  labelPosition?: 'LEFT' | 'RIGHT';
  options?: FieldOptionConfig[];
  defaultReason?: string;
  timezoneLabel?: string;
}

export interface DocumentField {
  id: string;
  envelopeId?: string;
  documentId: string;
  signerId?: string;
  quorumOrder?: number;
  slotIndex?: number;
  fieldName: string;
  fieldKind: FieldKind;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  config: FieldConfig;
  value?: FieldSubmission;
  signed?: boolean;
}

export interface FieldSubmission {
  fieldId: string;
  value?: string | boolean;
  imageBase64?: string;
  reason?: string;
  textValue?: string;
}

export interface EnvelopeEvent {
  id: number;
  envelopeId: string;
  eventType: string;
  actor: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface Envelope {
  id: string;
  title: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  padesLevel: 'NONE' | 'PREPARED' | 'B-T' | 'B-LTA';
  cocPath?: string;
  cocPadesLevel?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface EnvelopeSummary extends Envelope {
  documents: EnvelopeDocument[];
  signers: EnvelopeSigner[];
  signingSteps?: SigningStep[];
  fieldCount: number;
  hasEncryption: boolean;
  eligibleOrders: number[];
}

export interface EnvelopeDetail extends Envelope {
  documents: EnvelopeDocument[];
  signers: EnvelopeSigner[];
  signingSteps?: SigningStep[];
  eligibleSignerIds: string[];
  fields: DocumentField[];
  events: EnvelopeEvent[];
}

export interface DashboardStats {
  total: number;
  draft: number;
  inProgress: number;
  completed: number;
  totalDocs: number;
  bltaSecured: number;
}

export interface DashboardResponse {
  stats: DashboardStats;
  envelopes: EnvelopeSummary[];
}

export interface VerificationResponse {
  statusCode?: number;
  status?: string;
  data?: {
    documentId?: string;
    overallStatus?: 'VALID' | 'WARNING' | 'INVALID';
    validationTime?: string;
    summary?: {
      totalSignatures?: number;
      totalDocumentTimestamps?: number;
      revisionCount?: number;
      allSignaturesValid?: boolean;
      highestPadesLevel?: string;
      isLtvEnabled?: boolean;
    };
    signatures?: Array<{
      fieldName?: string;
      status?: string;
      padesLevel?: string;
      isLtvEnabled?: boolean;
      signingTime?: string;
      signatureAlgorithm?: { name?: string };
      hashAlgorithm?: { name?: string };
      signer?: { commonName?: string; organization?: string };
      integrity?: { byteRangeValid?: boolean; coversEntireDocument?: boolean };
      revocation?: { status?: string; checkedVia?: string; dataSource?: string };
    }>;
    documentTimestamps?: Array<{
      type?: string;
      status?: string;
      padesLevel?: string;
      isLtvEnabled?: boolean;
      time?: string;
      tsa?: { name?: string };
    }>;
  };
}
