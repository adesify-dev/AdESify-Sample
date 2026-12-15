<script lang="ts">
  import {
    ArrowLeft,
    Award,
    CheckCircle2,
    Download,
    Eye,
    FileText,
    Lock,
    ShieldCheck,
    Trash2,
  } from 'lucide-svelte';
  import { api } from '../lib/api';
  import type { EnvelopeDetail, VerificationResponse } from '../lib/types';
  import PdfCanvas from '../components/PdfCanvas.svelte';
  import WorkflowTimeline from '../components/WorkflowTimeline.svelte';

  interface Props {
    envelope: EnvelopeDetail;
    onBack: () => void;
    onDeleted: () => void;
  }

  let { envelope, onBack, onDeleted }: Props = $props();

  let previewTarget = $state<{ kind: 'doc' | 'coc'; id: string; label: string; url: string; password: string }>({
    kind: 'coc',
    id: 'coc',
    label: 'Certificate of Completion (B-LTA)',
    url: api.cocPdfUrl(envelope.id, false),
    password: '',
  });
  let docViewerPasswords = $state<Record<string, string>>({});
  let verifyReports = $state<Record<string, VerificationResponse>>({});
  let verifyingKey = $state<string | null>(null);
  let verifyError = $state('');
  let deleting = $state(false);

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

  async function runVerifyDoc(docId: string) {
    verifyError = '';
    verifyingKey = docId;
    try {
      const res = await api.verifyDocument(envelope.id, docId);
      verifyReports = { ...verifyReports, [docId]: res };
    } catch (err) {
      verifyError = err instanceof Error ? err.message : 'Verification failed';
    } finally {
      verifyingKey = null;
    }
  }

  async function runVerifyCoc() {
    verifyError = '';
    verifyingKey = 'coc';
    try {
      const res = await api.verifyCoc(envelope.id);
      verifyReports = { ...verifyReports, coc: res };
    } catch (err) {
      verifyError = err instanceof Error ? err.message : 'CoC verification failed';
    } finally {
      verifyingKey = null;
    }
  }

  async function handleDelete() {
    deleting = true;
    try {
      await api.deleteEnvelope(envelope.id);
      onDeleted();
    } finally {
      deleting = false;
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
          <span class="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700">
            <CheckCircle2 class="h-3.5 w-3.5" /> {envelope.status} · {envelope.padesLevel}
          </span>
        </div>
        <div class="font-mono text-[10px] text-[#8A847B]">{envelope.id}</div>
      </div>
    </div>

    <button
      type="button"
      disabled={deleting}
      onclick={handleDelete}
      class="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
    >
      <Trash2 class="h-3.5 w-3.5" />
      {deleting ? 'Deleting...' : 'Delete'}
    </button>
  </div>

  <!-- Timeline -->
  <WorkflowTimeline signers={envelope.signers} signingSteps={envelope.signingSteps} eligibleSignerIds={[]} />

  {#if verifyError}
    <div class="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
      {verifyError}
    </div>
  {/if}

  <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
    <!-- Left Column: CoC + Documents + Audit Log -->
    <div class="space-y-4 lg:col-span-5">
      <!-- Certificate of Completion -->
      <div class="portal-surface space-y-3.5 rounded-xl border-l-[3px] border-l-emerald-600 p-5">
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <Award class="h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <div class="text-[14px] font-semibold tracking-[-0.015em] text-[#111318]">
                Certificate of Completion
              </div>
              <div class="font-mono text-[11px] text-[#57534E]">
                Sealed &amp; extended · {envelope.cocPadesLevel || 'B-LTA'}
              </div>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            onclick={() =>
              (previewTarget = {
                kind: 'coc',
                id: 'coc',
                label: 'Certificate of Completion (B-LTA)',
                url: api.cocPdfUrl(envelope.id, false),
                password: '',
              })}
            class="portal-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
          >
            <Eye class="h-3.5 w-3.5" /> Preview
          </button>
          <a
            href={api.cocPdfUrl(envelope.id, true)}
            class="portal-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
          >
            <Download class="h-3.5 w-3.5" /> Download CoC
          </a>
          <button
            type="button"
            disabled={verifyingKey === 'coc'}
            onclick={runVerifyCoc}
            class="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100/80"
          >
            <ShieldCheck class="h-3.5 w-3.5" />
            {verifyingKey === 'coc' ? 'Verifying...' : 'Verify'}
          </button>
        </div>

        {#if verifyReports.coc?.data}
          {@const rep = verifyReports.coc.data}
          <div class="space-y-1.5 rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-3 font-mono text-[11px]">
            <div class="flex items-center justify-between font-semibold">
              <span class={rep.overallStatus === 'VALID' ? 'text-emerald-700' : 'text-amber-700'}>
                {rep.overallStatus}
              </span>
              <span class="text-[#1D4ED8]">{rep.summary?.highestPadesLevel} · LTV={String(rep.summary?.isLtvEnabled)}</span>
            </div>
            {#each rep.signatures || [] as sig}
              <div class="border-t border-[#E6E3DC] pt-1.5 text-[10px] text-[#57534E]">
                {sig.signer?.commonName} · {sig.padesLevel} · {sig.status}
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Signed Documents -->
      <div class="portal-surface space-y-3 rounded-xl p-5">
        <div class="flex items-baseline justify-between">
          <h2 class="text-xs font-semibold text-[#111318]">Signed Documents</h2>
          <span class="font-mono text-[11px] text-[#8A847B]">{envelope.documents.length}</span>
        </div>

        {#each envelope.documents as doc}
          {@const rep = verifyReports[doc.id]?.data}
          <div class="space-y-2.5 rounded-xl border border-[#E6E3DC] bg-[#FAF9F6]/60 p-3.5 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <FileText class="h-4 w-4 shrink-0 text-[#57534E]" />
              <div class="min-w-0 flex-1">
                <div class="truncate font-semibold text-[#111318]">{doc.filename}</div>
                <div class="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#57534E]">
                  <span class="text-[#1D4ED8]">{doc.padesLevel}</span>
                  {#if doc.hasDestPassword}
                    <span class="inline-flex items-center gap-0.5 text-amber-700">
                      <Lock class="h-2.5 w-2.5" /> encrypted
                    </span>
                  {/if}
                </div>
              </div>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                onclick={() =>
                  (previewTarget = {
                    kind: 'doc',
                    id: doc.id,
                    label: doc.filename,
                    url: api.documentPdfUrl(envelope.id, doc.id, false, doc.revision),
                    password: docViewerPasswords[doc.id] || '',
                  })}
                class="portal-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                <Eye class="h-3 w-3" /> Preview
              </button>
              <a
                href={api.documentPdfUrl(envelope.id, doc.id, true, doc.revision)}
                class="portal-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                <Download class="h-3 w-3" /> Download B-LTA
              </a>
              <button
                type="button"
                disabled={verifyingKey === doc.id}
                onclick={() => runVerifyDoc(doc.id)}
                class="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100/80"
              >
                <ShieldCheck class="h-3 w-3" />
                {verifyingKey === doc.id ? 'Verifying...' : 'Verify'}
              </button>
            </div>

            {#if rep}
              <div class="space-y-1.5 rounded-lg border border-[#E6E3DC] bg-white p-3 font-mono text-[11px]">
                <div class="flex items-center justify-between font-semibold">
                  <span class={rep.overallStatus === 'VALID' ? 'text-emerald-700' : 'text-amber-700'}>
                    {rep.overallStatus}
                  </span>
                  <span class="text-[#1D4ED8]">
                    {rep.summary?.highestPadesLevel} · LTV={String(rep.summary?.isLtvEnabled)}
                  </span>
                </div>
                {#each rep.signatures || [] as sig}
                  <div class="border-t border-[#EFECE6] pt-1.5 text-[10px]">
                    <div class="flex justify-between font-semibold text-[#111318]">
                      <span>{sig.fieldName} ({sig.signer?.commonName})</span>
                      <span class="text-emerald-700">{sig.status} · {sig.padesLevel}</span>
                    </div>
                    <div class="text-[#8A847B]">
                      {sig.signatureAlgorithm?.name} · ByteRange={String(sig.integrity?.byteRangeValid)} · Rev={sig.revocation?.status || 'OK'}
                    </div>
                  </div>
                {/each}
                {#each rep.documentTimestamps || [] as ts}
                  <div class="border-t border-[#EFECE6] pt-1.5 text-[10px] text-[#1D4ED8]">
                    DocTimeStamp ({ts.tsa?.name || 'TSA'}) · {ts.padesLevel} · {ts.status}
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>

      <!-- Audit Trail -->
      <div class="portal-surface space-y-2.5 rounded-xl p-5">
        <h2 class="text-xs font-semibold text-[#111318]">Audit Log</h2>
        <div class="max-h-56 divide-y divide-[#EFECE6] overflow-y-auto text-[11px]">
          {#each envelope.events as ev}
            <div class="flex items-start justify-between gap-2 py-2">
              <div>
                <span class="font-mono font-medium text-[#111318]">{ev.eventType}</span>
                <span class="text-[#8A847B]"> · {ev.actor}</span>
              </div>
              <span class="shrink-0 font-mono text-[10px] text-[#8A847B] tabular-nums">
                {new Date(ev.createdAt).toLocaleTimeString()}
              </span>
            </div>
          {/each}
        </div>
      </div>
    </div>

    <!-- Right Column: Live PDF Preview -->
    <div class="space-y-2.5 lg:col-span-7">
      <div class="portal-surface flex items-center justify-between rounded-xl px-4 py-2.5 text-xs">
        <span class="font-medium text-[#111318]">{previewTarget.label}</span>
        <span class="font-mono text-[10px] text-[#8A847B]">read-only preview</span>
      </div>
      <PdfCanvas
        pdfUrl={previewTarget.url}
        password={previewTarget.password}
        mode="view"
      />
    </div>
  </div>
</div>
