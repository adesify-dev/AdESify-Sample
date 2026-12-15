<script lang="ts">
  import {
    ArrowLeft,
    CheckCircle2,
    FileText,
    Lock,
    PenTool,
    ShieldCheck,
    Upload,
  } from 'lucide-svelte';
  import { api } from '../lib/api';
  import {
    findNextUnclaimedSlot,
    isQuorumStep,
    quorumSlotKey,
  } from '../lib/quorum';
  import type {
    EnvelopeDetail,
    FieldSubmission,
  } from '../lib/types';
  import PdfCanvas from '../components/PdfCanvas.svelte';
  import SignaturePad from '../components/SignaturePad.svelte';
  import WorkflowTimeline from '../components/WorkflowTimeline.svelte';

  interface Props {
    envelope: EnvelopeDetail;
    onUpdated: (next: EnvelopeDetail) => void;
    onBack: () => void;
  }

  let { envelope, onUpdated, onBack }: Props = $props();

  let selectedSignerId = $state<string>(envelope.eligibleSignerIds[0] || '');
  let activeDocId = $state<string>(envelope.documents[0]?.id || '');
  let submissions = $state<Record<string, FieldSubmission>>({});
  let docViewerPasswords = $state<Record<string, string>>({});
  let signing = $state(false);
  let errorMsg = $state('');

  $effect(() => {
    if (
      !selectedSignerId ||
      !envelope.eligibleSignerIds.includes(selectedSignerId)
    ) {
      selectedSignerId = envelope.eligibleSignerIds[0] || '';
    }
    if (!activeDocId && envelope.documents[0]) {
      activeDocId = envelope.documents[0].id;
    }
  });

  // Load viewer passwords for encrypted prepared documents
  $effect(() => {
    for (const doc of envelope.documents) {
      if ((doc.hasDestPassword || doc.hasSourcePassword) && docViewerPasswords[doc.id] === undefined) {
        api
          .getViewerPassword(envelope.id, doc.id)
          .then((pw) => {
            docViewerPasswords = { ...docViewerPasswords, [doc.id]: pw };
          })
          .catch(() => {});
      }
    }
  });

  let activeSigner = $derived(
    envelope.signers.find((s) => s.id === selectedSignerId) ?? null,
  );
  let activeStep = $derived(
    activeSigner
      ? (envelope.signingSteps || []).find((st) => st.signingOrder === activeSigner.signingOrder) ?? null
      : null,
  );
  let activeIsQuorum = $derived(isQuorumStep(activeStep));
  let claimingSlotIndex = $derived(
    activeIsQuorum && activeStep
      ? findNextUnclaimedSlot(envelope.fields, activeStep.signingOrder, activeStep.quorumRequired)
      : 0,
  );
  let activeAssigneeKey = $derived(
    activeIsQuorum && activeStep && claimingSlotIndex > 0
      ? quorumSlotKey(activeStep.signingOrder, claimingSlotIndex)
      : selectedSignerId,
  );
  let activeDoc = $derived(
    envelope.documents.find((d) => d.id === activeDocId) ?? null,
  );
  let signerFields = $derived.by(() => {
    if (!activeSigner) return [];
    if (activeIsQuorum && activeStep && claimingSlotIndex > 0) {
      return envelope.fields.filter(
        (f) => f.quorumOrder === activeStep.signingOrder && f.slotIndex === claimingSlotIndex && !f.signed,
      );
    }
    return envelope.fields.filter((f) => f.signerId === selectedSignerId && !f.signed);
  });
  let activeDocFields = $derived(
    envelope.fields.filter((f) => f.documentId === activeDocId),
  );
  let isFinalSigner = $derived.by(() => {
    if (!activeSigner) return false;
    const steps = envelope.signingSteps || [];
    if (steps.length === 0) {
      return envelope.signers.filter((s) => s.status === 'PENDING').length === 1;
    }
    const unsatisfied = steps.filter((st) => st.status !== 'SATISFIED');
    if (unsatisfied.length !== 1) return false;
    const lastStep = unsatisfied[0];
    return (
      lastStep.signingOrder === activeSigner.signingOrder &&
      lastStep.signedCount + 1 >= lastStep.quorumRequired
    );
  });
  let willWaiveRemainingInStep = $derived(
    Boolean(
      activeIsQuorum &&
        activeStep &&
        activeStep.signedCount + 1 >= activeStep.quorumRequired &&
        activeStep.totalSigners - (activeStep.signedCount + 1) > 0,
    ),
  );

  // Initialize default field submissions for active signer's target fields
  $effect(() => {
    const targetFields = signerFields;
    let changed = false;
    const next = { ...submissions };
    for (const f of targetFields) {
      if (!next[f.id]) {
        changed = true;
        if (f.fieldKind === 'CFR_PART_21_SIGNATURE') {
          next[f.id] = {
            fieldId: f.id,
            imageBase64: '',
            reason: f.config.defaultReason || 'Reviewed and Approved',
          };
        } else if (f.fieldKind === 'TEXT') {
          next[f.id] = {
            fieldId: f.id,
            value: f.config.placeholder || '',
          };
        } else if (f.fieldKind === 'CHECKBOX') {
          next[f.id] = {
            fieldId: f.id,
            value: true,
          };
        } else if (f.fieldKind === 'RADIO' || f.fieldKind === 'DROPDOWN') {
          next[f.id] = {
            fieldId: f.id,
            value: f.config.options?.[0]?.value || '',
          };
        } else {
          next[f.id] = { fieldId: f.id };
        }
      }
    }
    if (changed) submissions = next;
  });

  function updateSub(fieldId: string, patch: Partial<FieldSubmission>) {
    submissions = {
      ...submissions,
      [fieldId]: {
        ...(submissions[fieldId] || { fieldId }),
        ...patch,
      },
    };
  }

  function handleImageFile(fieldId: string, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateSub(fieldId, { imageBase64: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  }

  async function submitSigning() {
    if (!activeSigner) return;
    errorMsg = '';

    // Validate required visual inputs
    for (const f of signerFields) {
      const sub = submissions[f.id];
      if (f.fieldKind === 'CFR_PART_21_SIGNATURE' && !sub?.imageBase64) {
        errorMsg = `Please draw, upload, or Auto Sign the CFR 21 Part 11 signature field "${f.fieldName}".`;
        return;
      }
      if (f.fieldKind === 'IMAGE' && !sub?.imageBase64) {
        errorMsg = `Please upload an image for field "${f.fieldName}".`;
        return;
      }
    }

    signing = true;
    try {
      const payload = signerFields.map((f) => submissions[f.id] || { fieldId: f.id });
      const updated = await api.signAsSigner(envelope.id, activeSigner.id, payload);
      submissions = {};
      onUpdated(updated);
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Signing failed';
    } finally {
      signing = false;
    }
  }
</script>

<div class="space-y-5">
  <!-- Header -->
  <div class="portal-surface flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
    <div class="flex items-center gap-3">
      <button
        type="button"
        onclick={onBack}
        class="portal-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium"
      >
        <ArrowLeft class="h-3.5 w-3.5" /> Back
      </button>
      <div class="h-5 w-px bg-[#E6E3DC]"></div>
      <div>
        <div class="flex items-center gap-2.5">
          <h1 class="text-[15px] font-semibold tracking-[-0.015em] text-[#111318]">{envelope.title}</h1>
          <span class="font-mono text-[11px] font-medium text-[#1D4ED8]">{envelope.padesLevel}</span>
        </div>
        <div class="font-mono text-[10px] text-[#8A847B]">
          {envelope.id} · select an eligible signer below
        </div>
      </div>
    </div>

    <span class="font-mono text-[11px] text-[#57534E]">
      {#if activeIsQuorum && activeStep}
        quorum {activeStep.signedCount}/{activeStep.quorumRequired} signed · {envelope.eligibleSignerIds.length} eligible
      {:else if envelope.eligibleSignerIds.length > 1}
        {envelope.eligibleSignerIds.length} parallel signers active
      {:else}
        sequential turn active
      {/if}
    </span>
  </div>

  <!-- Workflow Timeline -->
  <WorkflowTimeline
    signers={envelope.signers}
    signingSteps={envelope.signingSteps}
    eligibleSignerIds={envelope.eligibleSignerIds}
    selectedSignerId={selectedSignerId}
    interactive={true}
    onSelectSigner={(id) => (selectedSignerId = id)}
  />

  {#if errorMsg}
    <div class="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
      {errorMsg}
    </div>
  {/if}

  <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
    <!-- Left: PDF Viewer -->
    <div class="space-y-3 lg:col-span-7">
      <div class="portal-surface flex flex-wrap gap-1.5 rounded-xl p-2">
        {#each envelope.documents as doc}
          <button
            type="button"
            onclick={() => (activeDocId = doc.id)}
            class={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              activeDocId === doc.id
                ? 'bg-[#111318] text-white'
                : 'text-[#57534E] hover:bg-[#F2F0EB] hover:text-[#111318]'
            }`}
          >
            <FileText class="h-3.5 w-3.5 opacity-75" />
            <span class="max-w-[160px] truncate">{doc.filename}</span>
            {#if doc.hasDestPassword}
              <Lock class="h-3 w-3 opacity-75" />
            {/if}
            <span class={`font-mono text-[10px] ${activeDocId === doc.id ? 'text-white/70' : 'text-[#8A847B]'}`}>
              {doc.padesLevel}
            </span>
          </button>
        {/each}
      </div>

      {#if activeDoc}
        <PdfCanvas
          pdfUrl={api.documentPdfUrl(envelope.id, activeDoc.id, false, activeDoc.revision)}
          password={docViewerPasswords[activeDoc.id] || ''}
          mode="sign"
          fields={activeDocFields}
          signers={envelope.signers}
          signingSteps={envelope.signingSteps}
          activeSignerId={selectedSignerId}
          activeAssigneeKey={activeAssigneeKey}
        />
      {/if}
    </div>

    <!-- Right: Active Signer Form -->
    <div class="space-y-4 lg:col-span-5">
      {#if activeSigner}
        <div class="portal-surface space-y-4 rounded-xl p-5">
          <div class="flex items-center justify-between border-b border-[#EFECE6] pb-3.5">
            <div class="flex items-center gap-2.5">
              <span class="h-2.5 w-2.5 rounded-full" style={`background-color:${activeSigner.color}`}></span>
              <div>
                <div class="text-[14px] font-semibold tracking-[-0.015em] text-[#111318]">
                  {activeSigner.displayName}
                </div>
                <div class="font-mono text-[10px] text-[#8A847B]">
                  Step {activeSigner.signingOrder} · {activeSigner.keyType} · PAdES B-T
                </div>
              </div>
            </div>
            {#if activeIsQuorum && activeStep && claimingSlotIndex > 0}
              <span class="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700">
                Claiming Slot {claimingSlotIndex} of {activeStep.quorumRequired}
              </span>
            {/if}
          </div>

          <div class="max-h-[540px] space-y-3 overflow-y-auto pr-1">
            {#each signerFields as field (field.id)}
              {@const docName = envelope.documents.find((d) => d.id === field.documentId)?.filename || 'Document'}
              {@const sub = submissions[field.id] || { fieldId: field.id }}

              <div class="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <div class="font-mono text-xs font-semibold text-[#111318]">{field.fieldName}</div>
                  <div class="flex items-center gap-2 font-mono text-[10px] text-[#8A847B]">
                    <span>{docName} · p.{field.page}</span>
                    <span class="text-[#1D4ED8]">
                      {field.fieldKind === 'CFR_PART_21_SIGNATURE' ? 'CFR_21' : field.fieldKind}
                    </span>
                  </div>
                </div>

                {#if field.fieldKind === 'CFR_PART_21_SIGNATURE'}
                  <div>
                    <label class="mb-1 block text-[11px] font-medium text-[#57534E]">
                      Signing Reason / Meaning
                    </label>
                    <input
                      type="text"
                      value={sub.reason || field.config.defaultReason || 'Reviewed and Approved'}
                      oninput={(e) => updateSub(field.id, { reason: e.currentTarget.value })}
                      class="portal-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <SignaturePad
                    value={sub.imageBase64 || ''}
                    signerName={activeSigner.certCn}
                    cfrMode={true}
                    reason={sub.reason || field.config.defaultReason || 'Reviewed and Approved'}
                    timezoneLabel={field.config.timezoneLabel || 'UTC'}
                    onChange={(img) => updateSub(field.id, { imageBase64: img })}
                  />
                {:else if field.fieldKind === 'SIGNATURE'}
                  <SignaturePad
                    value={sub.imageBase64 || ''}
                    signerName={activeSigner.certCn}
                    onChange={(img) => updateSub(field.id, { imageBase64: img })}
                  />
                {:else if field.fieldKind === 'TEXT'}
                  {@const textPresets = [
                    { label: 'Signer Name (Cert CN)', value: '{{cert:cn}}' },
                    { label: 'Signing Date (dd MMM yyyy)', value: '{{date:dd MMM yyyy}}' },
                    { label: 'Signing Date & Time (UTC)', value: '{{date:dd MMM yyyy HH:mm}} UTC' },
                    { label: 'ISO Date (yyyy-MM-dd)', value: '{{date:yyyy-MM-dd}}' },
                  ]}
                  {@const matchedPreset = textPresets.find((p) => p.value === String(sub.value ?? ''))?.value || '__custom__'}
                  <div class="space-y-1.5">
                    <select
                      value={matchedPreset}
                      onchange={(e) => {
                        const v = e.currentTarget.value;
                        if (v !== '__custom__') {
                          updateSub(field.id, { value: v });
                        }
                      }}
                      class="portal-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <option value="__custom__">Custom Text</option>
                      {#each textPresets as p}
                        <option value={p.value}>{p.label}</option>
                      {/each}
                    </select>
                    <input
                      type="text"
                      value={String(sub.value ?? '')}
                      placeholder={field.config.placeholder || 'Enter value'}
                      oninput={(e) => updateSub(field.id, { value: e.currentTarget.value })}
                      class="portal-input w-full rounded-lg px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                {:else if field.fieldKind === 'CHECKBOX'}
                  <label class="inline-flex items-center gap-2 text-xs font-medium text-[#111318]">
                    <input
                      type="checkbox"
                      checked={Boolean(sub.value)}
                      onchange={(e) => updateSub(field.id, { value: e.currentTarget.checked })}
                      class="accent-[#111318]"
                    />
                    {field.config.labelText || 'Checked'}
                  </label>
                {:else if field.fieldKind === 'RADIO'}
                  <div class="space-y-1.5">
                    {#each field.config.options || [] as opt}
                      <label class="flex items-center gap-2 text-xs text-[#111318]">
                        <input
                          type="radio"
                          name={field.id}
                          checked={sub.value === opt.value}
                          onchange={() => updateSub(field.id, { value: opt.value })}
                          class="accent-[#111318]"
                        />
                        {opt.label || opt.value}
                      </label>
                    {/each}
                  </div>
                {:else if field.fieldKind === 'DROPDOWN'}
                  <select
                    value={String(sub.value ?? '')}
                    onchange={(e) => updateSub(field.id, { value: e.currentTarget.value })}
                    class="portal-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    {#each field.config.options || [] as opt}
                      <option value={opt.value}>{opt.label || opt.value}</option>
                    {/each}
                  </select>
                {:else if field.fieldKind === 'IMAGE'}
                  <div class="space-y-2">
                    <label class="portal-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium">
                      <Upload class="h-3.5 w-3.5" />
                      Upload Image (PNG/JPG)
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        onchange={(e) => handleImageFile(field.id, e)}
                        class="hidden"
                      />
                    </label>
                    {#if sub.imageBase64}
                      <img src={sub.imageBase64} alt="Uploaded stamp" class="max-h-20 rounded border border-[#E6E3DC] bg-white p-1" />
                    {/if}
                  </div>
                {/if}
              </div>
            {/each}
          </div>

          <div class="space-y-2.5 border-t border-[#EFECE6] pt-3.5">
            {#if isFinalSigner}
              <div class="flex items-start gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/60 p-2.5 text-[11px] text-emerald-900">
                <ShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <span>
                  {#if willWaiveRemainingInStep && activeStep}
                    Completes <strong>{activeStep.quorumRequired}-of-{activeStep.totalSigners} quorum</strong> — waives remaining {activeStep.totalSigners - (activeStep.signedCount + 1)} signer(s), submits <strong>PAdES-B-T</strong>, extends all documents to <strong>PAdES-B-LTA</strong>, and seals the <strong>Certificate of Completion</strong>.
                  {:else}
                    Final signer — submits <strong>PAdES-B-T</strong>, extends all documents to <strong>PAdES-B-LTA</strong>, and seals the <strong>Certificate of Completion</strong>.
                  {/if}
                </span>
              </div>
            {:else if willWaiveRemainingInStep && activeStep}
              <div class="flex items-start gap-2 rounded-lg border border-indigo-200/80 bg-indigo-50/60 p-2.5 text-[11px] text-indigo-900">
                <ShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
                <span>
                  Satisfies Step {activeStep.signingOrder} quorum ({activeStep.quorumRequired} of {activeStep.totalSigners}) — waives remaining {activeStep.totalSigners - (activeStep.signedCount + 1)} signer(s) and unlocks the next step.
                </span>
              </div>
            {/if}

            {#if errorMsg}
              <div class="break-words rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] font-medium text-rose-800">
                {errorMsg}
              </div>
            {/if}

            <button
              type="button"
              disabled={signing}
              onclick={submitSigning}
              class="portal-btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium disabled:opacity-45"
            >
              <PenTool class="h-3.5 w-3.5" />
              {#if signing}
                {isFinalSigner
                  ? 'Signing B-T → Extending B-LTA → Sealing CoC...'
                  : 'Applying PAdES-B-T Signature...'}
              {:else if isFinalSigner}
                Complete Signing (B-T → B-LTA + CoC)
              {:else}
                Sign as {activeSigner.displayName} (PAdES-B-T)
              {/if}
            </button>
          </div>
        </div>
      {:else}
        <div class="portal-surface rounded-xl p-6 text-center text-xs text-[#57534E]">
          <CheckCircle2 class="mx-auto h-6 w-6 text-emerald-600" />
          <p class="mt-2 font-semibold text-[#111318]">No pending eligible signers.</p>
        </div>
      {/if}
    </div>
  </div>
</div>
