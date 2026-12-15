<script lang="ts">
  import { Check, Clock, MinusCircle } from 'lucide-svelte';
  import { isQuorumStep } from '../lib/quorum';
  import type { EnvelopeSigner, SigningStep } from '../lib/types';

  interface Props {
    signers: EnvelopeSigner[];
    signingSteps?: SigningStep[];
    eligibleSignerIds: string[];
    selectedSignerId?: string;
    interactive?: boolean;
    onSelectSigner?: (signerId: string) => void;
  }

  let {
    signers,
    signingSteps = [],
    eligibleSignerIds,
    selectedSignerId = '',
    interactive = false,
    onSelectSigner,
  }: Props = $props();

  let stepByOrder = $derived.by(() => {
    const m = new Map<number, SigningStep>();
    for (const st of signingSteps) m.set(st.signingOrder, st);
    return m;
  });

  let tiers = $derived.by(() => {
    const map = new Map<number, EnvelopeSigner[]>();
    for (const s of signers) {
      const list = map.get(s.signingOrder) ?? [];
      list.push(s);
      map.set(s.signingOrder, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  });
</script>

<div class="flex flex-wrap items-stretch gap-2.5">
  {#each tiers as [order, group], tierIdx}
    {@const stepMeta = stepByOrder.get(order)}
    {@const isQ = isQuorumStep(stepMeta)}
    {@const qMet = Boolean(stepMeta && stepMeta.status === 'SATISFIED')}
    <div class="flex items-center gap-2.5">
      <div class={`portal-surface rounded-xl px-3 py-2.5 ${isQ && qMet ? 'border-emerald-200/90' : ''}`}>
        <div class="mb-2 flex items-center justify-between gap-3">
          <span class="font-mono text-[10px] font-semibold text-[#57534E]">
            STEP {order}
          </span>
          {#if isQ && stepMeta}
            <span class={`font-mono text-[10px] font-medium ${qMet ? 'text-emerald-700' : 'text-indigo-700'}`}>
              {qMet
                ? `quorum met · ${stepMeta.signedCount}/${stepMeta.totalSigners}`
                : `quorum ${stepMeta.signedCount}/${stepMeta.quorumRequired} (of ${stepMeta.totalSigners})`}
            </span>
          {:else}
            <span class={`font-mono text-[10px] ${group.length > 1 ? 'text-[#1D4ED8]' : 'text-[#8A847B]'}`}>
              {group.length > 1 ? `parallel · ${group.length}` : 'sequential'}
            </span>
          {/if}
        </div>

        <div class="flex flex-wrap gap-2">
          {#each group as signer}
            {@const isEligible = eligibleSignerIds.includes(signer.id)}
            {@const isSelected = selectedSignerId === signer.id}
            {@const isSigned = signer.status === 'SIGNED'}
            {@const isSkipped = signer.status === 'SKIPPED'}

            <button
              type="button"
              disabled={!interactive || !isEligible}
              onclick={() => interactive && isEligible && onSelectSigner?.(signer.id)}
              class={`flex items-center gap-2.5 rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                isSigned
                  ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                  : isSkipped
                    ? 'border-[#E6E3DC] bg-[#F5F4F0] text-[#8A847B] opacity-75'
                    : isSelected
                      ? 'border-[#111318] bg-[#111318] text-white shadow-xs'
                      : isEligible
                        ? 'border-amber-300/90 bg-amber-50/50 text-[#111318] hover:border-[#111318] hover:bg-white'
                        : 'border-[#E6E3DC] bg-[#FAF9F6] text-[#8A847B]'
              } ${interactive && isEligible ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span
                class="h-2 w-2 shrink-0 rounded-full"
                style={`background-color: ${isSkipped ? '#A8A29E' : signer.color}`}
              ></span>
              <div class="min-w-0">
                <div class={`truncate text-xs font-medium leading-tight ${isSkipped ? 'line-through' : ''}`}>
                  {signer.displayName}
                </div>
                <div
                  class={`mt-0.5 flex items-center gap-1.5 font-mono text-[10px] ${
                    isSelected ? 'text-white/75' : 'text-[#57534E]'
                  }`}
                >
                  <span>{signer.keyType}</span>
                  <span>·</span>
                  {#if isSigned}
                    <span class="inline-flex items-center gap-0.5 text-emerald-700">
                      <Check class="h-2.5 w-2.5" /> B-T
                    </span>
                  {:else if isSkipped}
                    <span class="inline-flex items-center gap-0.5 text-[#8A847B]">
                      <MinusCircle class="h-2.5 w-2.5" /> waived
                    </span>
                  {:else if isEligible}
                    <span class={isSelected ? 'text-amber-300' : 'text-amber-700'}>ready</span>
                  {:else}
                    <span class="inline-flex items-center gap-0.5">
                      <Clock class="h-2.5 w-2.5" /> waiting
                    </span>
                  {/if}
                </div>
              </div>
            </button>
          {/each}
        </div>
      </div>

      {#if tierIdx < tiers.length - 1}
        <span class="font-mono text-xs text-[#8A847B]">→</span>
      {/if}
    </div>
  {/each}
</div>
