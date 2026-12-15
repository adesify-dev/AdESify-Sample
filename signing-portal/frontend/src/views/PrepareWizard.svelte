<script lang="ts">
  import {
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    FileText,
    Lock,
    Play,
    Save,
    Trash2,
    Upload,
    Users,
  } from 'lucide-svelte';
  import { api } from '../lib/api';
  import {
    buildFieldAssignees,
    fieldAssigneeKey,
  } from '../lib/quorum';
  import type {
    DocumentField,
    EnvelopeDetail,
    FieldKind,
    MockSignerProfile,
  } from '../lib/types';
  import FieldInspector from '../components/FieldInspector.svelte';
  import FieldPalette from '../components/FieldPalette.svelte';
  import PdfCanvas from '../components/PdfCanvas.svelte';

  interface Props {
    envelope: EnvelopeDetail;
    mockSigners: MockSignerProfile[];
    onEnvelopeUpdated: (next: EnvelopeDetail) => void;
    onPrepared: (next: EnvelopeDetail) => void;
    onBack: () => void;
  }

  let {
    envelope,
    mockSigners,
    onEnvelopeUpdated,
    onPrepared,
    onBack,
  }: Props = $props();

  let step = $state<1 | 2 | 3>(1);
  let titleInput = $state(envelope.title);

  // Step 1 upload passwords
  let uploadSourcePw = $state('');
  let uploadDestEncrypt = $state(false);
  let uploadDestUserPw = $state('');
  let uploadDestOwnerPw = $state('');
  let uploading = $state(false);

  // Step 2 signers & per-order quorum local draft
  let selectedOrders = $state<Record<string, { enabled: boolean; order: number }>>({});
  let stepQuorums = $state<Record<number, number>>({});

  // Step 3 fields local draft
  let activeDocId = $state<string>(envelope.documents[0]?.id || '');
  let activeAssigneeKey = $state<string>('');
  let activeTool = $state<FieldKind | null>('CFR_PART_21_SIGNATURE');
  let selectedFieldId = $state<string>('');
  let localFields = $state<DocumentField[]>(JSON.parse(JSON.stringify($state.snapshot(envelope.fields) || [])));
  let docViewerPasswords = $state<Record<string, string>>({});

  let busyMsg = $state('');
  let errorMsg = $state('');

  let fieldAssignees = $derived(buildFieldAssignees(envelope.signers, envelope.signingSteps));

  // Sync local state when envelope prop updates
  $effect(() => {
    titleInput = envelope.title;
    if (!activeDocId && envelope.documents.length > 0) {
      activeDocId = envelope.documents[0].id;
    }
    if (activeDocId && !envelope.documents.some((d) => d.id === activeDocId)) {
      activeDocId = envelope.documents[0]?.id || '';
    }
    if (!activeAssigneeKey && fieldAssignees.length > 0) {
      activeAssigneeKey = fieldAssignees[0].key;
    }
    if (activeAssigneeKey && !fieldAssignees.some((a) => a.key === activeAssigneeKey)) {
      activeAssigneeKey = fieldAssignees[0]?.key || '';
    }

    const nextOrders: Record<string, { enabled: boolean; order: number }> = {};
    for (const ms of mockSigners) {
      const existing = envelope.signers.find((s) => s.mockPkiId === ms.id);
      nextOrders[ms.id] = {
        enabled: Boolean(existing),
        order: existing?.signingOrder ?? 1,
      };
    }
    selectedOrders = nextOrders;

    const nextQuorums: Record<number, number> = {};
    for (const st of envelope.signingSteps || []) {
      nextQuorums[st.signingOrder] = st.quorumRequired;
    }
    stepQuorums = nextQuorums;
  });

  // Load PDF viewer passwords for encrypted source PDFs
  $effect(() => {
    for (const doc of envelope.documents) {
      if (doc.hasSourcePassword && docViewerPasswords[doc.id] === undefined) {
        api.getViewerPassword(envelope.id, doc.id).then((pw) => {
          docViewerPasswords = { ...docViewerPasswords, [doc.id]: pw };
        }).catch(() => {});
      }
    }
  });

  let selectedField = $derived(localFields.find((f) => f.id === selectedFieldId) ?? null);
  let activeDocFields = $derived(localFields.filter((f) => f.documentId === activeDocId));
  let activeDoc = $derived(envelope.documents.find((d) => d.id === activeDocId) ?? null);

  let missingSigAssignees = $derived(
    fieldAssignees.filter(
      (a) =>
        !localFields.some(
          (f) =>
            fieldAssigneeKey(f) === a.key &&
            (f.fieldKind === 'SIGNATURE' || f.fieldKind === 'CFR_PART_21_SIGNATURE'),
        ),
    ),
  );

  let missingSigDocs = $derived(
    envelope.documents.filter(
      (d) =>
        !localFields.some(
          (f) =>
            f.documentId === d.id &&
            (f.fieldKind === 'SIGNATURE' || f.fieldKind === 'CFR_PART_21_SIGNATURE'),
        ),
    ),
  );

  let canPrepare = $derived(
    !busyMsg &&
      localFields.length > 0 &&
      missingSigAssignees.length === 0 &&
      missingSigDocs.length === 0,
  );

  let enabledSignersCount = $derived(
    Object.values(selectedOrders).filter((x) => x.enabled).length,
  );

  let parallelSummary = $derived.by(() => {
    const groups = new Map<number, string[]>();
    for (const ms of mockSigners) {
      const cfg = selectedOrders[ms.id];
      if (!cfg?.enabled) continue;
      const list = groups.get(cfg.order) ?? [];
      list.push(ms.displayName);
      groups.set(cfg.order, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  });

  function effectiveStepQuorum(order: number, total: number): number {
    if (total <= 1) return 1;
    const raw = stepQuorums[order];
    if (!raw || raw > total || raw < 1) return total;
    return raw;
  }

  function setStepQuorum(order: number, value: number, total: number) {
    const clamped = Math.max(1, Math.min(total, value));
    stepQuorums = { ...stepQuorums, [order]: clamped };
  }

  async function saveTitleIfChanged() {
    const trimmed = titleInput.trim();
    if (trimmed && trimmed !== envelope.title) {
      const next = await api.updateEnvelopeTitle(envelope.id, trimmed);
      onEnvelopeUpdated(next);
    }
  }

  async function handleFileSelect(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (files.length === 0) return;

    errorMsg = '';
    uploading = true;
    try {
      await saveTitleIfChanged();
      let latest = envelope;
      for (const file of files) {
        if (latest.documents.length >= 3) {
          errorMsg = 'Maximum of 3 PDFs per envelope reached.';
          break;
        }
        latest = await api.uploadDocument(envelope.id, file, {
          sourcePassword: uploadSourcePw.trim() || undefined,
          destUserPassword: uploadDestEncrypt ? uploadDestUserPw.trim() || undefined : undefined,
          destOwnerPassword: uploadDestEncrypt ? uploadDestOwnerPw.trim() || undefined : undefined,
        });
      }
      onEnvelopeUpdated(latest);
      if (!activeDocId && latest.documents[0]) {
        activeDocId = latest.documents[0].id;
      }
      uploadSourcePw = '';
      uploadDestUserPw = '';
      uploadDestOwnerPw = '';
      uploadDestEncrypt = false;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Upload failed';
    } finally {
      uploading = false;
      input.value = '';
    }
  }

  async function removeDoc(docId: string) {
    errorMsg = '';
    try {
      const next = await api.deleteDocument(envelope.id, docId);
      localFields = localFields.filter((f) => f.documentId !== docId);
      onEnvelopeUpdated(next);
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Delete failed';
    }
  }

  async function saveSignersAndContinue(goNext: boolean) {
    errorMsg = '';
    const chosen = mockSigners
      .filter((ms) => selectedOrders[ms.id]?.enabled)
      .map((ms) => ({
        mockPkiId: ms.id,
        signingOrder: Math.max(1, Number(selectedOrders[ms.id]?.order || 1)),
      }));

    if (chosen.length === 0) {
      errorMsg = 'Select at least 1 signer from Mock-PKI.';
      return;
    }

    const quorumsPayload: Record<number, number> = {};
    for (const [ord, names] of parallelSummary) {
      quorumsPayload[ord] = effectiveStepQuorum(ord, names.length);
    }

    busyMsg = 'Saving signers...';
    try {
      await saveTitleIfChanged();
      const next = await api.setSigners(envelope.id, chosen, quorumsPayload);
      onEnvelopeUpdated(next);
      // Drop fields belonging to removed signers or invalidated quorum slots
      const nextAssignees = buildFieldAssignees(next.signers, next.signingSteps);
      const validKeys = new Set(nextAssignees.map((a) => a.key));
      localFields = localFields.filter((f) => validKeys.has(fieldAssigneeKey(f)));
      if (!activeAssigneeKey || !validKeys.has(activeAssigneeKey)) {
        activeAssigneeKey = nextAssignees[0]?.key || '';
      }
      if (goNext) step = 3;
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to save signers';
    } finally {
      busyMsg = '';
    }
  }

  function createField(kind: FieldKind, page: number, x: number, y: number) {
    if (!activeDocId) {
      errorMsg = 'Upload a PDF document first.';
      return;
    }
    if (!activeAssigneeKey && fieldAssignees[0]) {
      activeAssigneeKey = fieldAssignees[0].key;
    }
    const assignee = fieldAssignees.find((a) => a.key === activeAssigneeKey);
    if (!assignee) {
      errorMsg = 'Select at least 1 signer in Step 2 first.';
      return;
    }

    const idx = localFields.length + 1;
    const isCfr = kind === 'CFR_PART_21_SIGNATURE';
    const dims: Record<FieldKind, { w: number; h: number }> = {
      CFR_PART_21_SIGNATURE: { w: 255, h: 60 },
      SIGNATURE: { w: 190, h: 55 },
      TEXT: { w: 170, h: 26 },
      IMAGE: { w: 140, h: 52 },
      CHECKBOX: { w: 120, h: 20 },
      RADIO: { w: 90, h: 20 },
      DROPDOWN: { w: 165, h: 28 },
    };

    const config: DocumentField['config'] = isCfr
      ? { defaultReason: 'Reviewed and Approved', timezoneLabel: 'UTC' }
      : kind === 'CHECKBOX'
        ? { labelText: 'I Agree', labelPosition: 'RIGHT' }
        : kind === 'IMAGE'
          ? { removeBackground: true }
          : kind === 'DROPDOWN'
            ? {
                options: [
                  { label: 'Approve', value: 'Approve' },
                  { label: 'Approve with Comments', value: 'Approve with Comments' },
                ],
              }
            : kind === 'RADIO'
              ? {
                  options: [
                    { label: 'Yes', value: 'Yes', page, x, y, width: 90, height: 20 },
                    { label: 'No', value: 'No', page, x, y: y + 26, width: 90, height: 20 },
                  ],
                }
              : kind === 'TEXT'
                ? { placeholder: 'Enter text or {{cert:cn}}', fontSize: '11' }
                : {};

    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    const id = `fld-${rand}`;
    const prefix = isCfr ? 'CFR_Sig' : kind.toLowerCase();
    const newField: DocumentField = {
      id,
      documentId: activeDocId,
      signerId: assignee.kind === 'signer' ? assignee.signerId : undefined,
      quorumOrder: assignee.kind === 'slot' ? assignee.quorumOrder : undefined,
      slotIndex: assignee.kind === 'slot' ? assignee.slotIndex : undefined,
      fieldName: `${prefix}_${idx}`,
      fieldKind: kind,
      page,
      x,
      y,
      width: dims[kind].w,
      height: dims[kind].h,
      config,
    };

    localFields = [...localFields, newField];
    selectedFieldId = id;
    activeTool = null;
  }

  function updateFieldRect(
    id: string,
    patch: { x: number; y: number; width: number; height: number },
  ) {
    localFields = localFields.map((f) => (f.id === id ? { ...f, ...patch } : f));
  }

  function updateRadioOptionPos(fieldId: string, optIdx: number, x: number, y: number) {
    localFields = localFields.map((f) => {
      if (f.id !== fieldId) return f;
      const opts = [...(f.config.options || [])];
      if (!opts[optIdx]) return f;
      opts[optIdx] = { ...opts[optIdx], x, y };
      return { ...f, config: { ...f.config, options: opts } };
    });
  }

  function updateField(updated: DocumentField) {
    localFields = localFields.map((f) => (f.id === updated.id ? updated : f));
  }

  function deleteField(id: string) {
    localFields = localFields.filter((f) => f.id !== id);
    if (selectedFieldId === id) selectedFieldId = '';
  }

  async function saveFieldsOnly() {
    errorMsg = '';
    busyMsg = 'Saving fields...';
    try {
      const next = await api.setFields(envelope.id, localFields);
      localFields = JSON.parse(JSON.stringify(next.fields || []));
      onEnvelopeUpdated(next);
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to save fields';
    } finally {
      busyMsg = '';
    }
  }

  async function handlePrepareEnvelope() {
    errorMsg = '';
    busyMsg = 'Saving fields & running /v1/pades/prepare across documents...';
    try {
      await saveTitleIfChanged();
      await api.setFields(envelope.id, localFields);
      const prepared = await api.prepareEnvelope(envelope.id);
      onPrepared(prepared);
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Prepare failed';
    } finally {
      busyMsg = '';
    }
  }
</script>

<div class="space-y-5">
  <!-- Top Bar -->
  <div class="portal-surface flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3">
    <div class="flex min-w-0 flex-1 items-center gap-3">
      <button
        type="button"
        onclick={onBack}
        class="portal-btn-secondary shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium"
      >
        <ArrowLeft class="h-3.5 w-3.5" /> Back
      </button>
      <div class="h-5 w-px shrink-0 bg-[#E6E3DC]"></div>
      <div class="min-w-0 flex-1 max-w-xl">
        <input
          type="text"
          bind:value={titleInput}
          onblur={saveTitleIfChanged}
          placeholder="Envelope name"
          class="w-full min-w-[240px] rounded-md border border-transparent px-2 py-0.5 text-[14px] font-semibold tracking-[-0.015em] text-[#111318] transition hover:border-[#E6E3DC] focus:border-[#111318] focus:bg-white focus:outline-none"
        />
        <div class="px-2 font-mono text-[10px] text-[#8A847B]">{envelope.id} · draft</div>
      </div>
    </div>

    <!-- Stepper -->
    <div class="flex shrink-0 items-center rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-0.5 text-xs">
      <button
        type="button"
        onclick={() => (step = 1)}
        class={`rounded-md px-3 py-1.5 font-medium transition ${
          step === 1 ? 'bg-[#111318] text-white shadow-xs' : 'text-[#57534E] hover:text-[#111318]'
        }`}
      >
        1. Documents ({envelope.documents.length}/3)
      </button>
      <button
        type="button"
        onclick={() => (step = 2)}
        class={`rounded-md px-3 py-1.5 font-medium transition ${
          step === 2 ? 'bg-[#111318] text-white shadow-xs' : 'text-[#57534E] hover:text-[#111318]'
        }`}
      >
        2. Signers ({envelope.signers.length}/4)
      </button>
      <button
        type="button"
        disabled={envelope.documents.length === 0 || envelope.signers.length === 0}
        onclick={() => (step = 3)}
        class={`rounded-md px-3 py-1.5 font-medium transition disabled:opacity-35 ${
          step === 3 ? 'bg-[#111318] text-white shadow-xs' : 'text-[#57534E] hover:text-[#111318]'
        }`}
      >
        3. Field Designer ({localFields.length})
      </button>
    </div>
  </div>

  {#if errorMsg}
    <div class="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
      {errorMsg}
    </div>
  {/if}

  <!-- STEP 1: PDFs & Encryption -->
  {#if step === 1}
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div class="space-y-4 lg:col-span-5">
        <div class="portal-surface space-y-4 rounded-xl p-5">
          <div class="flex items-baseline justify-between">
            <h2 class="text-[14px] font-semibold tracking-[-0.015em] text-[#111318]">
              Upload Documents
            </h2>
            <span class="font-mono text-[11px] text-[#8A847B] tabular-nums">
              {envelope.documents.length} / 3 PDFs
            </span>
          </div>

          <label
            class={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-7 text-center transition ${
              envelope.documents.length >= 3 || uploading
                ? 'cursor-not-allowed border-[#E6E3DC] bg-[#FAF9F6] opacity-50'
                : 'border-[#D3CEC4] bg-[#FAF9F6] hover:border-[#111318] hover:bg-white'
            }`}
          >
            <Upload class="h-5 w-5 text-[#57534E]" />
            <span class="mt-2.5 text-xs font-semibold text-[#111318]">
              {uploading ? 'Uploading PDF...' : 'Select PDF files to attach'}
            </span>
            <span class="mt-0.5 text-[11px] text-[#8A847B]">Up to 3 documents · Max 50 MB each</span>
            <input
              type="file"
              accept="application/pdf"
              multiple
              disabled={envelope.documents.length >= 3 || uploading}
              onchange={handleFileSelect}
              class="hidden"
            />
          </label>

          <div class="space-y-2.5 border-t border-[#EFECE6] pt-3.5 text-xs">
            <div>
              <label class="mb-1 block text-[11px] font-medium text-[#57534E]">
                Source PDF Password <span class="text-[#8A847B]">(optional)</span>
              </label>
              <input
                type="password"
                bind:value={uploadSourcePw}
                placeholder="Only if uploaded PDF is encrypted"
                class="portal-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>

            <label class="flex items-center gap-2 pt-0.5 text-[11px] font-medium text-[#111318]">
              <input type="checkbox" bind:checked={uploadDestEncrypt} />
              Encrypt signed output (<code class="font-mono text-[10px] text-[#57534E]">destination.security</code>)
            </label>

            {#if uploadDestEncrypt}
              <div class="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label class="mb-0.5 block text-[10px] font-medium text-[#8A847B]">User Password</label>
                  <input
                    type="password"
                    bind:value={uploadDestUserPw}
                    placeholder="Open password"
                    class="portal-input w-full rounded-md px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <label class="mb-0.5 block text-[10px] font-medium text-[#8A847B]">Owner Password</label>
                  <input
                    type="password"
                    bind:value={uploadDestOwnerPw}
                    placeholder="Defaults to user"
                    class="portal-input w-full rounded-md px-2 py-1 text-xs"
                  />
                </div>
              </div>
            {/if}
          </div>
        </div>

        <!-- Uploaded List -->
        <div class="portal-surface space-y-3 rounded-xl p-5">
          <h3 class="text-xs font-semibold text-[#111318]">Attached Documents</h3>
          {#if envelope.documents.length === 0}
            <p class="text-xs text-[#8A847B]">No PDFs attached yet.</p>
          {:else}
            <div class="divide-y divide-[#EFECE6] rounded-lg border border-[#E6E3DC]">
              {#each envelope.documents as doc}
                <div
                  class={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs transition ${
                    activeDocId === doc.id ? 'bg-[#FAF9F6]' : 'bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onclick={() => (activeDocId = doc.id)}
                    class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <FileText class={`h-4 w-4 shrink-0 ${activeDocId === doc.id ? 'text-[#111318]' : 'text-[#8A847B]'}`} />
                    <div class="min-w-0">
                      <div class="truncate font-medium text-[#111318]">{doc.filename}</div>
                      <div class="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#8A847B]">
                        <span>doc #{doc.docOrder}</span>
                        {#if doc.hasSourcePassword}
                          <span class="inline-flex items-center gap-0.5 text-amber-700">
                            <Lock class="h-2.5 w-2.5" /> source pw
                          </span>
                        {/if}
                        {#if doc.hasDestPassword}
                          <span class="inline-flex items-center gap-0.5 text-[#1D4ED8]">
                            <Lock class="h-2.5 w-2.5" /> encrypted output
                          </span>
                        {/if}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onclick={() => removeDoc(doc.id)}
                    class="rounded-md p-1 text-[#8A847B] transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              {/each}
            </div>
          {/if}

          <div class="flex justify-end pt-2">
            <button
              type="button"
              disabled={envelope.documents.length === 0}
              onclick={() => (step = 2)}
              class="portal-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-35"
            >
              Next: Select Signers <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div class="lg:col-span-7">
        {#if activeDoc}
          <PdfCanvas
            pdfUrl={api.documentPdfUrl(envelope.id, activeDoc.id, false, activeDoc.revision)}
            password={docViewerPasswords[activeDoc.id] || ''}
            mode="view"
          />
        {:else}
          <div class="flex h-[540px] items-center justify-center rounded-xl border border-dashed border-[#D3CEC4] bg-[#FAF9F6] text-xs text-[#8A847B]">
            Upload a PDF on the left to preview it here.
          </div>
        {/if}
      </div>
    </div>

  <!-- STEP 2: Signers & Order -->
  {:else if step === 2}
    <div class="portal-surface space-y-6 rounded-xl p-6">
      <div class="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 class="text-[16px] font-semibold tracking-[-0.02em] text-[#111318]">
            Signers &amp; Routing Order
          </h2>
          <p class="mt-0.5 text-xs text-[#57534E]">
            Use equal order numbers for <strong class="font-medium text-[#111318]">parallel</strong> or <strong class="font-medium text-[#111318]">quorum (M-of-N)</strong> signing, or ascending numbers (1 → 2 → 3 → 4) for <strong class="font-medium text-[#111318]">sequential</strong> signing.
          </p>
        </div>
        <span class="font-mono text-xs text-[#57534E] tabular-nums">
          {enabledSignersCount} / 4 selected
        </span>
      </div>

      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
        {#each mockSigners as ms}
          {@const entry = selectedOrders[ms.id] || { enabled: false, order: 1 }}
          <div
            style={entry.enabled ? `border-left-color: ${ms.color};` : ''}
            class={`rounded-xl border p-4 transition ${
              entry.enabled
                ? 'border-[#111318] border-l-[3px] bg-white shadow-xs'
                : 'border-[#E6E3DC] bg-[#FAF9F6]/70 hover:border-[#D3CEC4] hover:bg-white'
            }`}
          >
            <div class="flex items-start justify-between gap-3">
              <label class="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={entry.enabled}
                  onchange={(e) => {
                    selectedOrders = {
                      ...selectedOrders,
                      [ms.id]: { ...entry, enabled: e.currentTarget.checked },
                    };
                  }}
                  class="mt-0.5 h-4 w-4 rounded border-[#D3CEC4] accent-[#111318]"
                />
                <div>
                  <div class="flex items-center gap-2">
                    <span class="h-2 w-2 rounded-full" style={`background-color:${ms.color}`}></span>
                    <span class="text-xs font-semibold text-[#111318]">{ms.displayName}</span>
                    <span class="font-mono text-[10px] text-[#8A847B]">{ms.keyType}</span>
                  </div>
                  <div class="mt-1 font-mono text-[10px] text-[#57534E]">CN={ms.certCn} · {ms.p12Filename}</div>
                  <div class="mt-1 text-[11px] text-[#8A847B]">{ms.description}</div>
                </div>
              </label>

              {#if entry.enabled}
                <div class="shrink-0">
                  <label class="block text-[10px] font-medium text-[#8A847B]">Order</label>
                  <input
                    type="number"
                    min="1"
                    max="4"
                    value={entry.order}
                    oninput={(e) => {
                      selectedOrders = {
                        ...selectedOrders,
                        [ms.id]: { ...entry, order: Math.max(1, Number(e.currentTarget.value)) },
                      };
                    }}
                    class="portal-input mt-0.5 w-14 rounded-md px-2 py-1 text-center font-mono text-xs font-semibold tabular-nums"
                  />
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </div>

      {#if parallelSummary.length > 0}
        <div class="rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] px-4 py-3 text-xs">
          <div class="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#57534E]">
            <Users class="h-3.5 w-3.5" />
            Routing Sequence
          </div>
          <div class="flex flex-wrap items-center gap-2">
            {#each parallelSummary as [ord, names], idx}
              {@const total = names.length}
              {@const q = effectiveStepQuorum(ord, total)}
              {@const isQ = total > 1 && q < total}
              <div class={`rounded-lg border px-3 py-2 ${isQ ? 'border-indigo-200 bg-indigo-50/40' : 'border-[#E6E3DC] bg-white'}`}>
                <div class="flex items-center justify-between gap-2.5">
                  <span class="font-mono text-[11px] font-semibold text-[#111318]">Step {ord}</span>
                  <span class={`font-mono text-[10px] font-medium ${isQ ? 'text-indigo-700' : total > 1 ? 'text-[#1D4ED8]' : 'text-[#8A847B]'}`}>
                    {#if isQ}
                      quorum {q}/{total}
                    {:else if total > 1}
                      parallel · all {total}
                    {:else}
                      sequential
                    {/if}
                  </span>
                </div>
                <div class="mt-0.5 text-[11px] text-[#57534E]">{names.join(' & ')}</div>
                {#if total > 1}
                  <div class="mt-2 flex items-center gap-2 border-t border-[#EFECE6] pt-2">
                    <label class="text-[10px] font-medium text-[#57534E]" for={`quorum-step-${ord}`}>
                      Required
                    </label>
                    <select
                      id={`quorum-step-${ord}`}
                      value={q}
                      onchange={(e) => setStepQuorum(ord, Number(e.currentTarget.value), total)}
                      class="portal-input rounded-md px-2 py-0.5 font-mono text-[11px] font-medium text-[#111318]"
                    >
                      {#each Array.from({ length: total }, (_, i) => i + 1) as m}
                        <option value={m}>
                          {m === total
                            ? `All (${total} of ${total})`
                            : m === 1
                              ? `Any 1 (1 of ${total})`
                              : `${m} of ${total} (Quorum)`}
                        </option>
                      {/each}
                    </select>
                  </div>
                {/if}
              </div>
              {#if idx < parallelSummary.length - 1}
                <span class="font-mono text-xs text-[#8A847B]">→</span>
              {/if}
            {/each}
          </div>
        </div>
      {/if}

      <div class="flex items-center justify-between border-t border-[#EFECE6] pt-4">
        <button
          type="button"
          onclick={() => (step = 1)}
          class="portal-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
        >
          <ArrowLeft class="h-3.5 w-3.5" /> Back to Documents
        </button>
        <button
          type="button"
          disabled={enabledSignersCount === 0 || Boolean(busyMsg)}
          onclick={() => saveSignersAndContinue(true)}
          class="portal-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-35"
        >
          {busyMsg || 'Next: Field Designer'} <ArrowRight class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>

  <!-- STEP 3: Field Designer -->
  {:else}
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <!-- Left Palette -->
      <div class="space-y-4 lg:col-span-3">
        <div class="portal-surface space-y-4 rounded-xl p-4">
          <div>
            <label class="mb-1.5 block text-[11px] font-medium text-[#57534E]">
              Active Signer / Quorum Slot
            </label>
            <select
              bind:value={activeAssigneeKey}
              class="portal-input w-full rounded-lg px-2.5 py-1.5 text-xs font-medium"
            >
              {#each fieldAssignees as a}
                <option value={a.key}>
                  {a.label}
                </option>
              {/each}
            </select>
          </div>

          <FieldPalette
            {activeTool}
            onSelectTool={(k) => (activeTool = k)}
            onQuickAdd={(k) => createField(k, 1, 72 + (localFields.length % 4) * 20, 120 + (localFields.length % 5) * 65)}
          />
        </div>
      </div>

      <!-- Center PDF Canvas -->
      <div class="space-y-3 lg:col-span-6">
        <!-- Document Tabs -->
        <div class="portal-surface flex flex-wrap items-center gap-1.5 rounded-xl p-2">
          {#each envelope.documents as doc}
            {@const cnt = localFields.filter((f) => f.documentId === doc.id).length}
            <button
              type="button"
              onclick={() => {
                activeDocId = doc.id;
                selectedFieldId = '';
              }}
              class={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeDocId === doc.id
                  ? 'bg-[#111318] text-white'
                  : 'text-[#57534E] hover:bg-[#F2F0EB] hover:text-[#111318]'
              }`}
            >
              <FileText class="h-3.5 w-3.5 opacity-75" />
              <span class="max-w-[150px] truncate">{doc.filename}</span>
              <span class={`font-mono text-[10px] ${activeDocId === doc.id ? 'text-white/70' : 'text-[#8A847B]'}`}>
                {cnt}
              </span>
            </button>
          {/each}
        </div>

        {#if activeDoc}
          <PdfCanvas
            pdfUrl={api.documentPdfUrl(envelope.id, activeDoc.id, false, activeDoc.revision)}
            password={docViewerPasswords[activeDoc.id] || ''}
            mode="edit"
            fields={activeDocFields}
            signers={envelope.signers}
            signingSteps={envelope.signingSteps}
            {selectedFieldId}
            activeAssigneeKey={activeAssigneeKey}
            {activeTool}
            onSelectField={(id) => (selectedFieldId = id)}
            onPlaceField={createField}
            onUpdateFieldRect={updateFieldRect}
            onUpdateRadioOptionPos={updateRadioOptionPos}
            onDeleteField={deleteField}
          />
        {/if}
      </div>

      <!-- Right Inspector + Prepare Action -->
      <div class="space-y-4 lg:col-span-3">
        <FieldInspector
          field={selectedField}
          assignees={fieldAssignees}
          onChange={updateField}
          onDelete={deleteField}
        />

        <div class="portal-surface space-y-3 rounded-xl p-4">
          <div class="text-xs font-semibold text-[#111318]">Prepare Envelope</div>
          <p class="text-[11px] leading-relaxed text-[#57534E]">
            Allocates AcroForm fields via <code class="font-mono text-[10px] text-[#111318]">/v1/pades/prepare</code> across {envelope.documents.length} {envelope.documents.length === 1 ? 'document' : 'documents'} and opens the Signing Room.
          </p>

          {#if missingSigAssignees.length > 0 || missingSigDocs.length > 0}
            <div class="space-y-1 rounded-lg border border-amber-200/90 bg-amber-50/70 p-2.5 text-[11px] text-amber-900">
              <div class="font-semibold">Required before proceeding:</div>
              {#each missingSigAssignees as a}
                <div>• <strong class="font-medium">{a.label}</strong> needs a Signature field</div>
              {/each}
              {#each missingSigDocs as d}
                <div>• <strong class="font-medium">{d.filename}</strong> needs at least one Signature</div>
              {/each}
            </div>
          {/if}

          {#if errorMsg}
            <div class="break-words rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] font-medium text-rose-800">
              {errorMsg}
            </div>
          {/if}

          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onclick={saveFieldsOnly}
            class="portal-btn-secondary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-45"
          >
            <Save class="h-3.5 w-3.5" /> Save Draft
          </button>

          <button
            type="button"
            disabled={!canPrepare}
            onclick={handlePrepareEnvelope}
            class="portal-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-medium disabled:opacity-35"
          >
            <Play class="h-3.5 w-3.5" />
            {busyMsg || 'Prepare & Proceed to Signing'}
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>
