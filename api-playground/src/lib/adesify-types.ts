/**
 * AdESify PAdES Engine OpenAPI 3.1.0 TypeScript Definitions
 * Strictly mapped to the official AdESify MCP OpenAPI specification.
 */

export type PadesProfile = "pades_b_b" | "pades_b_t" | "pades_b_lt" | "pades_b_lta";

export type ExtendTargetLevel = "B-LT" | "B-LTA";

export type RevocationStrategy = "OCSP_CRL" | "OCSP_ONLY" | "CRL_ONLY";

export type ExtendDigestAlgorithm =
  | "SHA-256"
  | "SHA-384"
  | "SHA-512"
  | "SHA3-256"
  | "SHA3-384"
  | "SHA3-512"
  | "SHAKE128"
  | "SHAKE256";

export type ExtendMode = "direct" | "deferred";

export type MdpPermission =
  | "NO_CHANGES"
  | "FORM_FILLING"
  | "FORM_FILLING_AND_ANNOTATIONS";

export type FieldType = "signature" | "initial" | "date" | "text" | "stamp";

export type DiagnosticFieldType =
  | "SIGNATURE"
  | "IMAGE"
  | "TEXT"
  | "CHECKBOX"
  | "RADIO"
  | "DROPDOWN"
  | "UNKNOWN";

export interface SourceDto {
  path?: string;
  base64?: string;
  password?: string;
}

export interface DestinationDto {
  path?: string;
  returnBase64?: boolean;
}

export interface KeyStoreDto {
  path: string;
  password: string;
  alias?: string;
}

export interface SecurityDto {
  padesProfile: PadesProfile;
  tsaProfile?: string;
  keyStore: KeyStoreDto;
}

export interface PermissionsDto {
  mdpPermission?: MdpPermission;
}

export interface TextAnchorDto {
  searchPattern: string;
  occurrence?: number;
  offsetX?: number;
  offsetY?: number;
}

export interface FieldLocationDto {
  page?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  textAnchor?: TextAnchorDto;
}

export interface StyleDto {
  fontProfile?: string;
  fontSize?: string;
  color?: string;
}

export interface AlignmentDto {
  horizontal?: "left" | "center" | "right";
  vertical?: "top" | "center" | "bottom";
  offsetX?: number;
  offsetY?: number;
}

export interface BoxStyleDto {
  borderWidth?: number;
  borderColor?: string;
  backgroundColor?: string;
  borderRadius?: number;
}

export interface AppearanceImageDto {
  value: string;
  fit?: "contain" | "cover" | "fill";
  alignment?: AlignmentDto;
}

export interface AppearanceTextDto {
  /**
   * Supports dynamic placeholders:
   * - `{{cert:cn}}`: Signer certificate Common Name
   * - `{{date:<SimpleDateFormat>}}`: e.g. `{{date:yyyy-MM-dd HH:mm:ss}}`
   */
  value: string;
  style?: StyleDto;
  alignment?: AlignmentDto;
}

export interface AppearanceDto {
  images?: AppearanceImageDto[];
  texts?: AppearanceTextDto[];
  alignment?: AlignmentDto;
  style?: StyleDto;
  name?: string;
  title?: string;
  reason?: string;
  location?: string;
  contactInfo?: string;
  boxStyle?: BoxStyleDto;
  image?: {
    base64?: string;
    path?: string;
  };
}

export interface LabelDto {
  text?: string;
  position?: "LEFT" | "RIGHT";
  gap?: number;
  style?: StyleDto;
}

export interface OptionDto {
  value?: string;
  label?: string | LabelDto;
  placement?: FieldLocationDto;
  appearance?: AppearanceDto;
}

export interface FieldDto {
  fieldId: string;
  type: FieldType;
  readOnly?: boolean;
  value?: string;
  options?: OptionDto[];
  label?: LabelDto;
  location: FieldLocationDto;
  appearance?: AppearanceDto;
}

export interface EnvelopeConfigDto {
  envelopeId: string;
}

export interface DocumentConfigDto {
  documentId: string;
  source: SourceDto;
  destination: DestinationDto;
  fields?: FieldDto[];
}

export interface EnvelopeRequestDto {
  testMode?: boolean;
  docMdpLevel?: 1 | 2 | 3;
  envelope: EnvelopeConfigDto;
  documents: DocumentConfigDto[];
}

export interface SignPassDocumentConfigDto {
  documentId: string;
  source: SourceDto;
  destination: DestinationDto;
  security: SecurityDto;
  permissions?: PermissionsDto;
  fields?: FieldDto[];
}

export interface SignPassRequestDto {
  testMode?: boolean;
  envelope: EnvelopeConfigDto;
  documents: SignPassDocumentConfigDto[];
}

export interface DeferInitRequestDto {
  document: {
    documentId: string;
    source: SourceDto;
    destination: DestinationDto;
    fields?: FieldDto[];
  };
  certificateChainBase64?: string[];
  digestAlgorithm?: string;
}

export interface DocumentInitResultDto {
  documentId: string;
  intermediatePdfPath?: string;
  payloadToSignBase64: string;
  rawAttributesBase64?: string;
  byteRange?: string;
  algorithm?: string;
}

export interface DeferInitResponseDto {
  documentInitialized?: DocumentInitResultDto;
  documentId?: string;
  hash?: string;
  estimatedSignatureSize?: number;
  destination?: DestinationDto & { base64?: string };
}

export interface DeferCompleteDocumentConfigDto {
  documentId: string;
  source: SourceDto;
  destination: DestinationDto;
  signatureBase64: string;
  certificateChainBase64: string[];
  tsaProfile?: string;
  tsaTokenBase64?: string;
  tsaBearerToken?: string;
}

export interface DeferCompleteRequestDto {
  document: DeferCompleteDocumentConfigDto;
}

export interface ExtendRequestDto {
  document: {
    documentId: string;
    source: SourceDto;
    destination: DestinationDto;
  };
  targetLevel?: ExtendTargetLevel;
  revocationStrategy?: RevocationStrategy;
  tsaProfile?: string;
  tsaBearerToken?: string;
}

export interface ExtendDeferInitRequestDto {
  document: {
    documentId: string;
    source: SourceDto;
    destination: DestinationDto;
  };
  revocationStrategy?: RevocationStrategy;
  digestAlgorithm?: ExtendDigestAlgorithm;
}

export interface ExtendDeferCompleteRequestDto {
  document: {
    documentId: string;
    source: SourceDto;
    destination: DestinationDto;
  };
  tsaTokenBase64: string;
}

export interface MockTimestampRequestDto {
  hashBase64: string;
  hashAlgorithm?: string;
  tsaProfile?: string;
}

export interface MockTimestampResponseDto {
  timestampTokenBase64: string;
  hashAlgorithm: string;
  tsaProfile: string;
}

export interface CocParticipantDto {
  name: string;
  email?: string;
  role?: string;
  status: string;
}

export interface CocSessionContextDto {
  ipAddress?: string;
  device?: string;
  authMethod?: string;
}

export interface CocAuditLogDto {
  timestamp: string;
  event: string;
  participantName: string;
  actorName?: string;
  sessionContext?: CocSessionContextDto;
  customDetails?: string[];
}

export interface GenerateCocRequestDto {
  envelopeId: string;
  transactionId: string;
  subject: string;
  docMdpLevel?: 1 | 2 | 3;
  destination: DestinationDto;
  participants?: CocParticipantDto[];
  recipients?: CocParticipantDto[];
  auditLogs?: CocAuditLogDto[];
}

export interface VerifyRequestDto {
  document: {
    documentId?: string;
    source: SourceDto;
  };
  diagnostics?: {
    includeFields?: boolean;
  };
}

export interface FieldCoordinatesDto {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WidgetDiagnosticDto {
  page: number;
  coordinates: FieldCoordinatesDto;
  exportValue?: string;
}

export interface FieldDiagnosticDto {
  fieldName: string;
  fieldType: DiagnosticFieldType;
  page: number;
  coordinates: FieldCoordinatesDto;
  value?: string;
  readOnly?: boolean;
  widgets?: WidgetDiagnosticDto[];
}

export interface SignatureVerificationItem {
  signatureName: string;
  signerName: string;
  signingTime: string;
  valid: boolean;
  coversWholeDocument: boolean;
  documentModified: boolean;
  certificateValid: boolean;
  ltvEnabled: boolean;
  timestampValid: boolean;
}

export interface VerificationResponseDto {
  documentId?: string;
  valid: boolean;
  signatureCount: number;
  signatures: SignatureVerificationItem[];
  diagnostics?: {
    fields: FieldDiagnosticDto[];
  };
}

export interface PdfResponseDto {
  documentId: string;
  destination?: DestinationDto & { base64?: string };
  base64?: string;
  success: boolean;
  errorMessage?: string;
}

export interface DocumentsResultDto {
  documentProcessed?: {
    isTestMode?: boolean;
    isCoc?: boolean;
  };
  documents: PdfResponseDto[];
}

export interface ApiResponse<T> {
  statusCode: number;
  status: string;
  message?: string;
  data?: T;
}

export interface HealthResponse {
  status: string;
  ready: boolean;
  reason?: string;
}

export interface EngineInfoData {
  account_id: string;
  app_id: string;
  plan_id: string;
  is_offline: boolean;
  last_sync_date: string;
  quota: number;
  allowance: number;
  grace_period: number;
  monthly_cycle_end: string;
  issue_datetime: string;
  expire_datetime: string;
}

export interface MockPkiCertProfile {
  id: "valid" | "expired" | "revoked" | "seal";
  label: string;
  commonName: string;
  subjectDn: string;
  issuerDn: string;
  keystorePath: string;
  keystorePassword: string;
  keystoreAlias: string;
  status: "VALID" | "EXPIRED" | "REVOKED";
  description: string;
  expectedOutcome: string;
  certificateChainBase64: string[];
}

