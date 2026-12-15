<script lang="ts">
  import { Plus, RefreshCw } from 'lucide-svelte';
  import type { HealthStatus } from '../lib/types';

  interface Props {
    activeView: 'dashboard' | 'prepare' | 'sign' | 'detail';
    health: HealthStatus | null;
    healthLoading: boolean;
    onNavigateDashboard: () => void;
    onNewEnvelope: () => void;
    onRefreshHealth: () => void;
  }

  let {
    activeView,
    health,
    healthLoading,
    onNavigateDashboard,
    onNewEnvelope,
    onRefreshHealth,
  }: Props = $props();

  let allReady = $derived(Boolean(health?.engine?.ready && health?.mockPki?.up));
</script>

<header class="sticky top-0 z-30 border-b border-[#E6E3DC] bg-[#F8F7F4]/88 backdrop-blur-md">
  <div class="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-5 sm:px-8">
    <div class="flex items-center gap-6">
      <button
        type="button"
        onclick={onNavigateDashboard}
        class="group flex items-center gap-2.5 text-left"
      >
        <img
          src="/adesify_icon_light.png"
          alt="AdESify"
          class="h-6 w-6 object-contain transition-transform duration-150 group-hover:scale-105"
        />
        <span class="text-[14px] font-semibold tracking-[-0.02em] text-[#111318]">
          AdESify
        </span>
        <span class="text-[#D3CEC4]">/</span>
        <span class="text-[13px] font-medium text-[#57534E]">Signing Portal</span>
        <span class="ml-0.5 rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#57534E]">
          Demo
        </span>
      </button>

      {#if activeView !== 'dashboard'}
        <nav class="hidden items-center sm:flex">
          <button
            type="button"
            onclick={onNavigateDashboard}
            class="text-xs font-medium text-[#57534E] transition hover:text-[#111318]"
          >
            All Envelopes
          </button>
        </nav>
      {/if}
    </div>

    <div class="flex items-center gap-3">
      <button
        type="button"
        onclick={onRefreshHealth}
        title="Refresh AdESify Engine & Mock-PKI status"
        class="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#57534E] transition hover:bg-[#EFECE6] hover:text-[#111318]"
      >
        <span
          class={`h-1.5 w-1.5 rounded-full ${
            allReady ? 'bg-emerald-600' : 'bg-amber-500 animate-pulse'
          }`}
        ></span>
        <span class="hidden md:inline font-mono text-[11px]">
          {#if !health}
            checking...
          {:else if allReady}
            engine · {health.tsaProfile}
          {:else if !health.engine?.up}
            engine offline
          {:else if !health.engine?.ready}
            license pending
          {:else}
            pki offline
          {/if}
        </span>
        <span class={healthLoading ? 'inline-flex animate-spin' : 'inline-flex'}>
          <RefreshCw class="h-3 w-3 opacity-60" />
        </span>
      </button>

      <div class="h-4 w-px bg-[#E6E3DC]"></div>

      <button
        type="button"
        onclick={onNewEnvelope}
        class="portal-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium"
      >
        <Plus class="h-3.5 w-3.5" />
        New Envelope
      </button>
    </div>
  </div>
</header>
