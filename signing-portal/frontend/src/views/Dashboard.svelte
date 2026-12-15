<script lang="ts">
  import {
    ArrowUpRight,
    Check,
    FileText,
    Lock,
    Plus,
    RefreshCw,
    Search,
    Trash2,
  } from 'lucide-svelte';
  import type { DashboardResponse, EnvelopeSummary } from '../lib/types';

  interface Props {
    dashboard: DashboardResponse | null;
    loading: boolean;
    onRefresh: () => void;
    onNewEnvelope: () => void;
    onOpenEnvelope: (env: EnvelopeSummary) => void;
    onDeleteEnvelope: (id: string) => Promise<void>;
  }

  let {
    dashboard,
    loading,
    onRefresh,
    onNewEnvelope,
    onOpenEnvelope,
    onDeleteEnvelope,
  }: Props = $props();

  let searchQuery = $state('');
  let confirmDeleteId = $state<string | null>(null);
  let deleting = $state(false);

  let filteredEnvelopes = $derived.by(() => {
    const list = dashboard?.envelopes ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        e.documents.some((d) => d.filename.toLowerCase().includes(q)),
    );
  });

  async function confirmDelete() {
    if (!confirmDeleteId) return;
    deleting = true;
    try {
      await onDeleteEnvelope(confirmDeleteId);
      confirmDeleteId = null;
    } finally {
      deleting = false;
    }
  }

  function statusDotClass(status: string): string {
    switch (status) {
      case 'COMPLETED':
        return 'bg-emerald-600';
      case 'IN_PROGRESS':
        return 'bg-amber-500';
      case 'FAILED':
        return 'bg-rose-600';
      default:
        return 'bg-[#8A847B]';
    }
  }

  function statusLabel(status: string): string {
    switch (status) {
      case 'COMPLETED':
        return 'Completed';
      case 'IN_PROGRESS':
        return 'In Signing';
      case 'FAILED':
        return 'Failed';
      default:
        return 'Draft';
    }
  }
</script>

<div class="space-y-8">
  <!-- Editorial Page Header -->
  <div class="flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 class="text-[26px] font-semibold tracking-[-0.03em] text-[#111318] leading-tight">
        Envelopes
      </h1>
      <p class="mt-1 text-[13px] text-[#57534E]">
        Multi-document PAdES signing, parallel, sequential &amp; quorum (M-of-N) routing, and B-LTA archival verification.
      </p>
    </div>

    <div class="flex items-center gap-2">
      <div class="relative">
        <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A847B]" />
        <input
          type="search"
          bind:value={searchQuery}
          placeholder="Search envelopes or PDFs..."
          class="portal-input w-56 rounded-lg py-1.5 pl-8 pr-3 text-xs sm:w-64"
        />
      </div>
      <button
        type="button"
        onclick={onRefresh}
        class="portal-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
      >
        <span class={loading ? 'inline-flex animate-spin' : 'inline-flex'}>
          <RefreshCw class="h-3.5 w-3.5 text-[#57534E]" />
        </span>
        Refresh
      </button>
    </div>
  </div>

  <!-- Archival Metric Strip (Single Unified Surface, Hairline Dividers) -->
  <div class="portal-surface grid grid-cols-2 divide-y divide-[#E6E3DC] overflow-hidden rounded-xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
    <div class="px-5 py-4">
      <div class="text-[11px] font-medium text-[#57534E]">Total Envelopes</div>
      <div class="mt-1.5 flex items-baseline gap-2">
        <span class="tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#111318]">
          {dashboard?.stats.total ?? 0}
        </span>
        <span class="font-mono text-[11px] text-[#8A847B]">
          {dashboard?.stats.totalDocs ?? 0} PDFs
        </span>
      </div>
    </div>

    <div class="px-5 py-4">
      <div class="text-[11px] font-medium text-[#57534E]">Drafts</div>
      <div class="mt-1.5 flex items-baseline gap-2">
        <span class="tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#111318]">
          {dashboard?.stats.draft ?? 0}
        </span>
        <span class="font-mono text-[11px] text-[#8A847B]">awaiting prepare</span>
      </div>
    </div>

    <div class="px-5 py-4">
      <div class="text-[11px] font-medium text-[#57534E]">In Signing</div>
      <div class="mt-1.5 flex items-baseline gap-2">
        <span class={`tabular-nums text-2xl font-semibold tracking-[-0.02em] ${(dashboard?.stats.inProgress ?? 0) > 0 ? 'text-amber-700' : 'text-[#111318]'}`}>
          {dashboard?.stats.inProgress ?? 0}
        </span>
        <span class="font-mono text-[11px] text-[#8A847B]">PAdES B-T</span>
      </div>
    </div>

    <div class="px-5 py-4">
      <div class="text-[11px] font-medium text-[#57534E]">Completed</div>
      <div class="mt-1.5 flex items-baseline gap-2">
        <span class={`tabular-nums text-2xl font-semibold tracking-[-0.02em] ${(dashboard?.stats.completed ?? 0) > 0 ? 'text-emerald-700' : 'text-[#111318]'}`}>
          {dashboard?.stats.completed ?? 0}
        </span>
        <span class="font-mono text-[11px] text-[#8A847B]">B-LTA + CoC</span>
      </div>
    </div>
  </div>

  <!-- Envelope Ledger -->
  <div class="portal-surface overflow-hidden rounded-xl">
    {#if filteredEnvelopes.length === 0}
      <div class="px-6 py-16 text-center">
        <p class="text-[15px] font-semibold tracking-[-0.015em] text-[#111318]">
          {searchQuery ? 'No matching envelopes' : 'No envelopes yet'}
        </p>
        <p class="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#57534E]">
          {searchQuery
            ? 'Try a different envelope title, ID, or PDF filename.'
            : 'Create an envelope to upload up to 3 PDFs, configure parallel or sequential Mock-PKI signers, and place raw or CFR 21 Part 11 signature fields.'}
        </p>
        {#if !searchQuery}
          <button
            type="button"
            onclick={onNewEnvelope}
            class="portal-btn-primary mt-5 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium"
          >
            <Plus class="h-3.5 w-3.5" />
            Create First Envelope
          </button>
        {/if}
      </div>
    {:else}
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-[#E6E3DC] text-left text-xs">
          <thead>
            <tr class="bg-[#FAF9F6] text-[11px] font-medium text-[#57534E]">
              <th class="px-5 py-3 font-medium">Envelope</th>
              <th class="px-4 py-3 font-medium">Documents</th>
              <th class="px-4 py-3 font-medium">Signers</th>
              <th class="px-4 py-3 font-medium">State &amp; Standard</th>
              <th class="px-4 py-3 font-medium">Updated</th>
              <th class="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#EFECE6] bg-white">
            {#each filteredEnvelopes as env (env.id)}
              <tr class="group transition-colors hover:bg-[#FAF9F6]">
                <td class="px-5 py-4 align-top">
                  <button
                    type="button"
                    onclick={() => onOpenEnvelope(env)}
                    class="text-left text-[13px] font-semibold tracking-[-0.01em] text-[#111318] transition group-hover:text-[#1D4ED8]"
                  >
                    {env.title}
                  </button>
                  <div class="mt-0.5 font-mono text-[11px] text-[#8A847B]">
                    {env.id} · {env.fieldCount} {env.fieldCount === 1 ? 'field' : 'fields'}
                  </div>
                </td>

                <td class="px-4 py-4 align-top">
                  {#if env.documents.length === 0}
                    <span class="text-[#8A847B]">None uploaded</span>
                  {:else}
                    <div class="space-y-1">
                      {#each env.documents as doc}
                        <div class="flex items-center gap-1.5 text-[12px] text-[#111318]">
                          <FileText class="h-3.5 w-3.5 shrink-0 text-[#8A847B]" />
                          <span class="max-w-[190px] truncate">{doc.filename}</span>
                          {#if doc.hasSourcePassword || doc.hasDestPassword}
                            <span title="Password protected">
                              <Lock class="h-3 w-3 text-amber-600" />
                            </span>
                          {/if}
                        </div>
                      {/each}
                    </div>
                  {/if}
                </td>

                <td class="px-4 py-4 align-top">
                  {#if env.signers.length === 0}
                    <span class="text-[#8A847B]">Unassigned</span>
                  {:else}
                    {@const quorumSteps = (env.signingSteps || []).filter((st) => st.quorumRequired > 0 && st.quorumRequired < st.totalSigners)}
                    <div class="space-y-1.5">
                      {#if quorumSteps.length > 0}
                        <div class="flex flex-wrap gap-1">
                          {#each quorumSteps as qs}
                            <span class="rounded border border-indigo-200 bg-indigo-50/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-700">
                              Step {qs.signingOrder} quorum {qs.quorumRequired}/{qs.totalSigners}
                            </span>
                          {/each}
                        </div>
                      {/if}
                      <div class="flex flex-wrap gap-1.5">
                        {#each env.signers as sg}
                          <span
                            class={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              sg.status === 'SIGNED'
                                ? 'border-emerald-200/80 bg-emerald-50/60 text-emerald-800'
                                : sg.status === 'SKIPPED'
                                  ? 'border-[#E6E3DC] bg-[#F5F4F0] text-[#8A847B] line-through'
                                  : 'border-[#E6E3DC] bg-[#FAF9F6] text-[#111318]'
                            }`}
                            title={sg.status === 'SKIPPED' ? 'Waived (quorum met)' : undefined}
                          >
                            <span class="h-1.5 w-1.5 rounded-full" style={`background-color:${sg.status === 'SKIPPED' ? '#A8A29E' : sg.color}`}></span>
                            <span class="font-mono text-[10px] text-[#8A847B]">#{sg.signingOrder}</span>
                            <span>{sg.displayName.replace('Mock ', '')}</span>
                            {#if sg.status === 'SIGNED'}
                              <Check class="h-3 w-3 text-emerald-600" />
                            {/if}
                          </span>
                        {/each}
                      </div>
                    </div>
                  {/if}
                </td>

                <td class="px-4 py-4 align-top">
                  <div class="flex items-center gap-2">
                    <span class={`h-1.5 w-1.5 rounded-full ${statusDotClass(env.status)}`}></span>
                    <span class="font-medium text-[#111318]">{statusLabel(env.status)}</span>
                  </div>
                  <div class="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-[#57534E]">
                    <span>{env.padesLevel}</span>
                    {#if env.cocPadesLevel}
                      <span class="text-[#D3CEC4]">·</span>
                      <span class="text-emerald-700">CoC {env.cocPadesLevel}</span>
                    {/if}
                  </div>
                </td>

                <td class="px-4 py-4 align-top font-mono text-[11px] text-[#8A847B] tabular-nums">
                  {new Date(env.updatedAt).toLocaleString(undefined, {
                    month: 'short',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </td>

                <td class="px-5 py-4 align-top text-right">
                  <div class="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onclick={() => onOpenEnvelope(env)}
                      class={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-medium transition ${
                        env.status === 'DRAFT'
                          ? 'portal-btn-secondary'
                          : env.status === 'IN_PROGRESS'
                            ? 'portal-btn-primary'
                            : 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/80'
                      }`}
                    >
                      {#if env.status === 'DRAFT'}
                        Prepare
                      {:else if env.status === 'IN_PROGRESS'}
                        Sign
                      {:else}
                        Verify
                      {/if}
                      <ArrowUpRight class="h-3 w-3 opacity-75" />
                    </button>

                    <button
                      type="button"
                      onclick={() => (confirmDeleteId = env.id)}
                      class="rounded-lg p-1.5 text-[#8A847B] transition hover:bg-rose-50 hover:text-rose-600"
                      title="Delete envelope"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>

{#if confirmDeleteId}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4 backdrop-blur-[2px]">
    <div class="portal-surface view-enter w-full max-w-sm rounded-xl p-6 shadow-xl">
      <h3 class="text-[15px] font-semibold tracking-[-0.015em] text-[#111318]">
        Delete Envelope?
      </h3>
      <p class="mt-2 text-xs leading-relaxed text-[#57534E]">
        This permanently removes <span class="font-mono font-medium text-[#111318]">{confirmDeleteId}</span>, its SQLite records, PDF revisions, and Certificate of Completion from disk.
      </p>
      <div class="mt-5 flex justify-end gap-2">
        <button
          type="button"
          disabled={deleting}
          onclick={() => (confirmDeleteId = null)}
          class="portal-btn-secondary rounded-lg px-3.5 py-1.5 text-xs font-medium"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onclick={confirmDelete}
          class="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
        >
          {deleting ? 'Deleting...' : 'Delete Permanently'}
        </button>
      </div>
    </div>
  </div>
{/if}
