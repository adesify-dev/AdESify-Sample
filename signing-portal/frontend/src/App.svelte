<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from './lib/api';
  import type {
    DashboardResponse,
    EnvelopeDetail as EnvelopeDetailType,
    EnvelopeSummary,
    HealthStatus,
    MockSignerProfile,
  } from './lib/types';
  import Navbar from './components/Navbar.svelte';
  import Dashboard from './views/Dashboard.svelte';
  import PrepareWizard from './views/PrepareWizard.svelte';
  import SigningRoom from './views/SigningRoom.svelte';
  import EnvelopeDetail from './views/EnvelopeDetail.svelte';

  let health = $state<HealthStatus | null>(null);
  let healthLoading = $state(false);
  let mockSigners = $state<MockSignerProfile[]>([]);
  let dashboard = $state<DashboardResponse | null>(null);
  let dashboardLoading = $state(false);

  let activeEnvelope = $state<EnvelopeDetailType | null>(null);
  let globalError = $state('');

  let activeView = $derived.by<'dashboard' | 'prepare' | 'sign' | 'detail'>(() => {
    if (!activeEnvelope) return 'dashboard';
    if (activeEnvelope.status === 'DRAFT') return 'prepare';
    if (activeEnvelope.status === 'IN_PROGRESS') return 'sign';
    return 'detail';
  });

  async function refreshHealth() {
    healthLoading = true;
    try {
      const [res] = await Promise.all([
        api.health(),
        new Promise((r) => setTimeout(r, 450)),
      ]);
      health = res;
    } catch {
      // keep previous
    } finally {
      healthLoading = false;
    }
  }

  async function refreshDashboard() {
    dashboardLoading = true;
    globalError = '';
    try {
      const [res] = await Promise.all([
        api.dashboard(),
        new Promise((r) => setTimeout(r, 450)),
      ]);
      dashboard = res;
    } catch (err) {
      globalError = err instanceof Error ? err.message : 'Failed to load dashboard';
    } finally {
      dashboardLoading = false;
    }
  }

  onMount(async () => {
    await Promise.all([
      refreshHealth(),
      refreshDashboard(),
      api.listMockSigners().then((res) => (mockSigners = res.signers)).catch(() => {}),
    ]);
  });

  async function handleNewEnvelope() {
    globalError = '';
    try {
      const created = await api.createEnvelope('');
      activeEnvelope = created;
      await refreshDashboard();
    } catch (err) {
      globalError = err instanceof Error ? err.message : 'Failed to create envelope';
    }
  }

  async function handleOpenEnvelope(summary: EnvelopeSummary) {
    globalError = '';
    try {
      activeEnvelope = await api.getEnvelope(summary.id);
    } catch (err) {
      globalError = err instanceof Error ? err.message : 'Failed to open envelope';
    }
  }

  async function handleDeleteEnvelope(id: string) {
    await api.deleteEnvelope(id);
    if (activeEnvelope?.id === id) activeEnvelope = null;
    await refreshDashboard();
  }

  async function goDashboard() {
    activeEnvelope = null;
    await refreshDashboard();
  }
</script>

<div class="min-h-screen bg-[#F8F7F4] text-[#111318]">
  <Navbar
    {activeView}
    {health}
    {healthLoading}
    onNavigateDashboard={goDashboard}
    onNewEnvelope={handleNewEnvelope}
    onRefreshHealth={refreshHealth}
  />

  <main class="mx-auto max-w-[1360px] px-5 py-7 sm:px-8">
    {#if globalError}
      <div class="mb-5 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-xs font-medium text-rose-800">
        <span>{globalError}</span>
        <button type="button" onclick={() => (globalError = '')} class="text-[11px] font-semibold text-rose-700 hover:underline">
          Dismiss
        </button>
      </div>
    {/if}

    {#if activeView === 'dashboard'}
      <div class="view-enter">
        <Dashboard
          {dashboard}
          loading={dashboardLoading}
          onRefresh={refreshDashboard}
          onNewEnvelope={handleNewEnvelope}
          onOpenEnvelope={handleOpenEnvelope}
          onDeleteEnvelope={handleDeleteEnvelope}
        />
      </div>
    {:else if activeView === 'prepare' && activeEnvelope}
      <div class="view-enter">
        <PrepareWizard
          envelope={activeEnvelope}
          {mockSigners}
          onEnvelopeUpdated={(next) => (activeEnvelope = next)}
          onPrepared={(next) => (activeEnvelope = next)}
          onBack={goDashboard}
        />
      </div>
    {:else if activeView === 'sign' && activeEnvelope}
      <div class="view-enter">
        <SigningRoom
          envelope={activeEnvelope}
          onUpdated={(next) => (activeEnvelope = next)}
          onBack={goDashboard}
        />
      </div>
    {:else if activeView === 'detail' && activeEnvelope}
      <div class="view-enter">
        <EnvelopeDetail
          envelope={activeEnvelope}
          onBack={goDashboard}
          onDeleted={goDashboard}
        />
      </div>
    {/if}
  </main>
</div>
