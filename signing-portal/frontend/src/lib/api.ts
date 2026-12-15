import type {
  DashboardResponse,
  DocumentField,
  EnvelopeDetail,
  FieldSubmission,
  HealthStatus,
  MockSignerProfile,
  VerificationResponse,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: text };
    }
  }
  if (!res.ok) {
    const msg =
      (typeof parsed.error === 'string' && parsed.error) ||
      (typeof parsed.message === 'string' && parsed.message) ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return parsed as T;
}

export const api = {
  health(): Promise<HealthStatus> {
    return request('/api/health');
  },

  listMockSigners(): Promise<{ signers: MockSignerProfile[] }> {
    return request('/api/signers');
  },

  dashboard(): Promise<DashboardResponse> {
    return request('/api/dashboard');
  },

  createEnvelope(title: string): Promise<EnvelopeDetail> {
    return request('/api/envelopes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
  },

  getEnvelope(id: string): Promise<EnvelopeDetail> {
    return request(`/api/envelopes/${encodeURIComponent(id)}`);
  },

  updateEnvelopeTitle(id: string, title: string): Promise<EnvelopeDetail> {
    return request(`/api/envelopes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
  },

  deleteEnvelope(id: string): Promise<{ deleted: boolean; id: string }> {
    return request(`/api/envelopes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  uploadDocument(
    envId: string,
    file: File,
    passwords: { sourcePassword?: string; destUserPassword?: string; destOwnerPassword?: string },
  ): Promise<EnvelopeDetail> {
    const fd = new FormData();
    fd.append('file', file);
    if (passwords.sourcePassword) fd.append('sourcePassword', passwords.sourcePassword);
    if (passwords.destUserPassword) fd.append('destUserPassword', passwords.destUserPassword);
    if (passwords.destOwnerPassword) fd.append('destOwnerPassword', passwords.destOwnerPassword);
    return request(`/api/envelopes/${encodeURIComponent(envId)}/documents`, {
      method: 'POST',
      body: fd,
    });
  },

  updateDocumentPasswords(
    envId: string,
    docId: string,
    passwords: { sourcePassword: string; destUserPassword: string; destOwnerPassword: string },
  ): Promise<EnvelopeDetail> {
    return request(
      `/api/envelopes/${encodeURIComponent(envId)}/documents/${encodeURIComponent(docId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(passwords),
      },
    );
  },

  deleteDocument(envId: string, docId: string): Promise<EnvelopeDetail> {
    return request(
      `/api/envelopes/${encodeURIComponent(envId)}/documents/${encodeURIComponent(docId)}`,
      { method: 'DELETE' },
    );
  },

  documentPdfUrl(envId: string, docId: string, download = false, cacheBust?: string | number): string {
    const qs = new URLSearchParams();
    if (download) qs.set('download', '1');
    if (cacheBust !== undefined) qs.set('v', String(cacheBust));
    const q = qs.toString();
    return `/api/envelopes/${encodeURIComponent(envId)}/documents/${encodeURIComponent(docId)}/pdf${q ? `?${q}` : ''}`;
  },

  async getViewerPassword(envId: string, docId: string): Promise<string> {
    const res = await request<{ password: string }>(
      `/api/envelopes/${encodeURIComponent(envId)}/documents/${encodeURIComponent(docId)}/viewer-auth`,
    );
    return res.password || '';
  },

  cocPdfUrl(envId: string, download = false): string {
    return `/api/envelopes/${encodeURIComponent(envId)}/coc/pdf${download ? '?download=1' : ''}`;
  },

  setSigners(
    envId: string,
    signers: Array<{ mockPkiId: string; signingOrder: number }>,
    stepQuorums?: Record<number, number>,
  ): Promise<EnvelopeDetail> {
    return request(`/api/envelopes/${encodeURIComponent(envId)}/signers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signers, stepQuorums }),
    });
  },

  setFields(envId: string, fields: DocumentField[]): Promise<EnvelopeDetail> {
    return request(`/api/envelopes/${encodeURIComponent(envId)}/fields`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
  },

  prepareEnvelope(envId: string): Promise<EnvelopeDetail> {
    return request(`/api/envelopes/${encodeURIComponent(envId)}/prepare`, {
      method: 'POST',
    });
  },

  signAsSigner(
    envId: string,
    signerId: string,
    submissions: FieldSubmission[],
  ): Promise<EnvelopeDetail> {
    return request(
      `/api/envelopes/${encodeURIComponent(envId)}/signers/${encodeURIComponent(signerId)}/sign`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissions }),
      },
    );
  },

  verifyDocument(envId: string, docId: string): Promise<VerificationResponse> {
    return request(
      `/api/envelopes/${encodeURIComponent(envId)}/documents/${encodeURIComponent(docId)}/verify`,
      { method: 'POST' },
    );
  },

  verifyCoc(envId: string): Promise<VerificationResponse> {
    return request(`/api/envelopes/${encodeURIComponent(envId)}/coc/verify`, {
      method: 'POST',
    });
  },
};
