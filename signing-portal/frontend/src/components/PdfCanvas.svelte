<script lang="ts">
  import { ChevronLeft, ChevronRight, Lock, Trash2, ZoomIn, ZoomOut } from 'lucide-svelte';
  import { loadPdfFromUrl, type PdfDocumentProxy } from '../lib/pdf';
  import { fieldAssigneeKey, slotColor } from '../lib/quorum';
  import type { DocumentField, EnvelopeSigner, FieldKind, SigningStep } from '../lib/types';

  interface Props {
    pdfUrl: string;
    password?: string;
    mode: 'edit' | 'sign' | 'view';
    fields?: DocumentField[];
    signers?: EnvelopeSigner[];
    signingSteps?: SigningStep[];
    selectedFieldId?: string;
    activeSignerId?: string;
    activeAssigneeKey?: string;
    activeTool?: FieldKind | null;
    onPageCountChange?: (count: number) => void;
    onSelectField?: (id: string) => void;
    onPlaceField?: (kind: FieldKind, page: number, x: number, y: number) => void;
    onUpdateFieldRect?: (
      id: string,
      patch: { x: number; y: number; width: number; height: number },
    ) => void;
    onUpdateRadioOptionPos?: (fieldId: string, optIdx: number, x: number, y: number) => void;
    onDeleteField?: (id: string) => void;
  }

  let {
    pdfUrl,
    password = '',
    mode,
    fields = [],
    signers = [],
    signingSteps: _signingSteps = [],
    selectedFieldId = '',
    activeSignerId = '',
    activeAssigneeKey = '',
    activeTool = null,
    onPageCountChange,
    onSelectField,
    onPlaceField,
    onUpdateFieldRect,
    onUpdateRadioOptionPos,
    onDeleteField,
  }: Props = $props();

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let overlayEl = $state<HTMLDivElement | null>(null);

  let pdfDoc = $state<PdfDocumentProxy | null>(null);
  let numPages = $state(1);
  let currentPage = $state(1);
  let scale = $state(1.15);
  let pageWidthPt = $state(595);
  let pageHeightPt = $state(842);
  let loading = $state(false);
  let loadError = $state('');

  let signerMap = $derived.by(() => {
    const m = new Map<string, EnvelopeSigner>();
    for (const s of signers) m.set(s.id, s);
    return m;
  });

  let pageFields = $derived(fields.filter((f) => f.page === currentPage));

  // Load PDF whenever pdfUrl or password changes
  $effect(() => {
    const url = pdfUrl;
    const pw = password;
    if (!url) return;

    let cancelled = false;
    loading = true;
    loadError = '';

    loadPdfFromUrl(url, pw)
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        if (pdfDoc) {
          pdfDoc.destroy();
        }
        pdfDoc = doc;
        numPages = doc.numPages;
        if (currentPage > doc.numPages) currentPage = 1;
        onPageCountChange?.(doc.numPages);
      })
      .catch((err) => {
        if (!cancelled) {
          loadError = err instanceof Error ? err.message : 'Unable to render PDF';
        }
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });

    return () => {
      cancelled = true;
    };
  });

  // Render active page to canvas
  $effect(() => {
    const doc = pdfDoc;
    const pg = currentPage;
    const sc = scale;
    const canvas = canvasEl;
    if (!doc || !canvas) return;

    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    let cancelled = false;

    doc.getPage(pg).then((page) => {
      if (cancelled) return;
      const baseVp = page.getViewport({ scale: 1 });
      pageWidthPt = baseVp.width;
      pageHeightPt = baseVp.height;

      const vp = page.getViewport({ scale: sc });
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = `${vp.width}px`;
      canvas.style.height = `${vp.height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderTask = page.render({ canvasContext: ctx, viewport: vp });
      return renderTask.promise;
    }).catch(() => {
      // Ignore cancelled renders
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  });

  function handleOverlayClick(e: MouseEvent) {
    if (mode !== 'edit' || !activeTool || !overlayEl) return;
    if (e.target !== overlayEl) return;
    const rect = overlayEl.getBoundingClientRect();
    const xPt = Math.max(0, Math.round((e.clientX - rect.left) / scale));
    const yPt = Math.max(0, Math.round((e.clientY - rect.top) / scale));
    onPlaceField?.(activeTool, currentPage, xPt, yPt);
  }

  function handleDrop(e: DragEvent) {
    if (mode !== 'edit' || !overlayEl) return;
    e.preventDefault();
    const kind = e.dataTransfer?.getData('application/x-adesify-field') as FieldKind;
    if (!kind) return;
    const rect = overlayEl.getBoundingClientRect();
    const xPt = Math.max(0, Math.round((e.clientX - rect.left) / scale));
    const yPt = Math.max(0, Math.round((e.clientY - rect.top) / scale));
    onPlaceField?.(kind, currentPage, xPt, yPt);
  }

  function startDragField(e: PointerEvent, field: DocumentField) {
    if (mode !== 'edit') {
      onSelectField?.(field.id);
      return;
    }
    e.stopPropagation();
    onSelectField?.(field.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = field.x;
    const origY = field.y;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      const nx = Math.max(0, Math.min(pageWidthPt - field.width, Math.round(origX + dx)));
      const ny = Math.max(0, Math.min(pageHeightPt - field.height, Math.round(origY + dy)));
      onUpdateFieldRect?.(field.id, {
        x: nx,
        y: ny,
        width: field.width,
        height: field.height,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startResizeField(e: PointerEvent, field: DocumentField) {
    if (mode !== 'edit') return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = field.width;
    const origH = field.height;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      if (field.fieldKind === 'CFR_PART_21_SIGNATURE') {
        const aspect = 255 / 60;
        const nw = Math.max(170, Math.min(pageWidthPt - field.x, Math.round(origW + dx)));
        const nh = Math.max(40, Math.round(nw / aspect));
        onUpdateFieldRect?.(field.id, {
          x: field.x,
          y: field.y,
          width: nw,
          height: nh,
        });
        return;
      }
      const nw = Math.max(18, Math.round(origW + dx));
      const nh = Math.max(16, Math.round(origH + dy));
      onUpdateFieldRect?.(field.id, {
        x: field.x,
        y: field.y,
        width: nw,
        height: nh,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startDragRadioOption(e: PointerEvent, field: DocumentField, optIdx: number) {
    if (mode !== 'edit') return;
    e.stopPropagation();
    onSelectField?.(field.id);
    const opt = field.config?.options?.[optIdx];
    if (!opt) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = opt.x ?? field.x;
    const origY = opt.y ?? field.y + optIdx * 24;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      onUpdateRadioOptionPos?.(
        field.id,
        optIdx,
        Math.max(0, Math.round(origX + dx)),
        Math.max(0, Math.round(origY + dy)),
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
</script>

<div class="flex flex-col overflow-hidden rounded-xl border border-[#E6E3DC] bg-[#ECE9E2]">
  <!-- Toolbar -->
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] bg-white px-3.5 py-2 text-xs">
    <div class="flex items-center gap-1">
      <button
        type="button"
        disabled={currentPage <= 1}
        onclick={() => (currentPage = Math.max(1, currentPage - 1))}
        class="rounded-md p-1 text-[#57534E] transition hover:bg-[#F2F0EB] hover:text-[#111318] disabled:opacity-35"
      >
        <ChevronLeft class="h-3.5 w-3.5" />
      </button>
      <span class="px-1.5 font-mono text-[11px] font-medium text-[#111318] tabular-nums">
        {currentPage} / {numPages}
      </span>
      <button
        type="button"
        disabled={currentPage >= numPages}
        onclick={() => (currentPage = Math.min(numPages, currentPage + 1))}
        class="rounded-md p-1 text-[#57534E] transition hover:bg-[#F2F0EB] hover:text-[#111318] disabled:opacity-35"
      >
        <ChevronRight class="h-3.5 w-3.5" />
      </button>
    </div>

    <div class="flex items-center gap-2">
      {#if password}
        <span class="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-amber-700">
          <Lock class="h-3 w-3" /> Unlocked
        </span>
      {/if}
      {#if mode === 'edit' && activeTool}
        <span class="rounded-md bg-[#111318] px-2 py-0.5 font-mono text-[10px] font-medium text-white">
          Place: {activeTool === 'CFR_PART_21_SIGNATURE' ? 'CFR_21_SIG' : activeTool}
        </span>
      {/if}

      <div class="flex items-center gap-0.5 rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] px-1 py-0.5">
        <button
          type="button"
          onclick={() => (scale = Math.max(0.6, +(scale - 0.15).toFixed(2)))}
          class="rounded p-1 text-[#57534E] hover:bg-white hover:text-[#111318]"
          title="Zoom Out"
        >
          <ZoomOut class="h-3.5 w-3.5" />
        </button>
        <span class="w-11 text-center font-mono text-[11px] text-[#111318] tabular-nums">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          onclick={() => (scale = Math.min(2, +(scale + 0.15).toFixed(2)))}
          class="rounded p-1 text-[#57534E] hover:bg-white hover:text-[#111318]"
          title="Zoom In"
        >
          <ZoomIn class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  </div>

  <!-- Stage -->
  <div class="relative flex min-h-[540px] flex-1 justify-center overflow-auto p-5 sm:p-7">
    {#if loadError}
      <div class="my-auto max-w-md rounded-xl border border-rose-200 bg-white p-5 text-center text-xs text-rose-800 shadow-xs">
        <p class="font-semibold">Unable to display PDF</p>
        <p class="mt-1 text-rose-700">{loadError}</p>
      </div>
    {:else}
      <div
        class="relative inline-block bg-white shadow-[0_6px_28px_rgba(17,19,24,0.10)] ring-1 ring-black/8"
        style={`width: ${pageWidthPt * scale}px; height: ${pageHeightPt * scale}px;`}
      >
        <canvas bind:this={canvasEl} class="block"></canvas>

        <!-- Interactive Overlay -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          bind:this={overlayEl}
          onclick={handleOverlayClick}
          ondragover={(e) => mode === 'edit' && e.preventDefault()}
          ondrop={handleDrop}
          class={`absolute inset-0 ${mode === 'edit' && activeTool ? 'cursor-crosshair' : ''}`}
        >
          {#each pageFields as field (field.id)}
            {@const signer = field.signerId ? signerMap.get(field.signerId) : undefined}
            {@const isSlotField = Boolean(field.quorumOrder && field.slotIndex)}
            {@const color = signer?.color || (isSlotField ? slotColor(field.quorumOrder!, field.slotIndex!) : '#2563EB')}
            {@const isSelected = selectedFieldId === field.id}
            {@const targetKey = activeAssigneeKey || activeSignerId}
            {@const isMine = Boolean(targetKey && (fieldAssigneeKey(field) === targetKey || field.signerId === targetKey))}
            {@const slotBadge = isSlotField ? `S${field.quorumOrder}·Slot ${field.slotIndex}` : ''}

            {#if field.fieldKind === 'RADIO' && field.config?.options?.length}
              {#each field.config.options as opt, idx}
                {@const ox = opt.x ?? field.x}
                {@const oy = opt.y ?? field.y + idx * 26}
                {@const ow = opt.width && opt.width >= 40 ? opt.width : 90}
                {@const oh = opt.height && opt.height >= 16 ? opt.height : 20}
                {@const opage = opt.page ?? field.page}
                {#if opage === currentPage}
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div
                    onpointerdown={(e) => startDragRadioOption(e, field, idx)}
                    style={`left:${ox * scale}px; top:${oy * scale}px; min-width:${ow * scale}px; height:${oh * scale}px; border-color:${color}; background-color:${field.signed ? 'rgba(16,185,129,0.14)' : `${color}18`};`}
                    class={`absolute flex select-none items-center gap-1.5 rounded border-2 px-1.5 text-[10px] font-semibold text-slate-800 shadow-xs ${
                      mode === 'edit' ? 'cursor-move' : 'cursor-pointer'
                    } ${isSelected ? 'z-20 ring-2 ring-blue-500/40' : 'z-10'} ${
                      mode === 'sign' && !isMine ? 'opacity-45' : ''
                    }`}
                  >
                    <span class="h-3 w-3 shrink-0 rounded-full border-2 bg-white" style={`border-color:${color}`}></span>
                    <span class="truncate">{opt.label || opt.value}</span>
                  </div>
                {/if}
              {/each}
            {:else if field.fieldKind === 'CHECKBOX'}
              {@const cbLabel = field.config?.labelText ?? 'I Agree'}
              {@const isLeftLabel = (field.config?.labelPosition || 'RIGHT').toUpperCase() === 'LEFT'}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                onpointerdown={(e) => startDragField(e, field)}
                style={`left:${field.x * scale}px; top:${field.y * scale}px; width:${field.width * scale}px; height:${field.height * scale}px; border-color:${color}; background-color:${field.signed ? 'rgba(16,185,129,0.14)' : `${color}18`};`}
                class={`absolute flex select-none items-center gap-1.5 overflow-hidden rounded border-2 px-1.5 text-[10px] font-semibold text-slate-800 transition-shadow ${
                  mode === 'edit' ? 'cursor-move' : 'cursor-pointer'
                } ${isSelected ? 'z-20 ring-2 ring-blue-500/50 shadow-md' : 'z-10'} ${
                  mode === 'sign' && !isMine ? 'opacity-45' : ''
                }`}
              >
                {#if isLeftLabel && cbLabel}
                  <span class="truncate">{cbLabel}</span>
                {/if}
                <span class="h-3 w-3 shrink-0 rounded-xs border-2 bg-white" style={`border-color:${color}`}></span>
                {#if !isLeftLabel && cbLabel}
                  <span class="truncate">{cbLabel}</span>
                {/if}
                {#if mode === 'edit' && isSelected}
                  <button
                    type="button"
                    onpointerdown={(e) => e.stopPropagation()}
                    onclick={(e) => {
                      e.stopPropagation();
                      onDeleteField?.(field.id);
                    }}
                    class="ml-auto shrink-0 rounded bg-white/90 p-0.5 text-rose-600 hover:bg-rose-50"
                    title="Delete field"
                  >
                    <Trash2 class="h-2.5 w-2.5" />
                  </button>
                {/if}
                {#if mode === 'edit'}
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div
                    onpointerdown={(e) => startResizeField(e, field)}
                    class="absolute right-0 bottom-0 h-2.5 w-2.5 cursor-nwse-resize rounded-tl bg-slate-800/70 hover:bg-blue-600"
                    title="Resize"
                  ></div>
                {/if}
              </div>
            {:else}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                onpointerdown={(e) => startDragField(e, field)}
                style={`left:${field.x * scale}px; top:${field.y * scale}px; width:${field.width * scale}px; height:${field.height * scale}px; border-color:${color}; background-color:${field.signed ? 'rgba(16,185,129,0.14)' : `${color}18`};`}
                class={`absolute flex select-none flex-col justify-between overflow-hidden rounded border-2 px-1.5 py-1 text-[10px] transition-shadow ${
                  mode === 'edit' ? 'cursor-move' : 'cursor-pointer'
                } ${isSelected ? 'z-20 ring-2 ring-blue-500/50 shadow-md' : 'z-10'} ${
                  mode === 'sign' && !isMine ? 'opacity-45' : ''
                } ${field.fieldKind === 'CFR_PART_21_SIGNATURE' ? 'border-dashed' : ''}`}
              >
                <div class="flex items-center justify-between gap-1">
                  <span
                    class="truncate rounded px-1 py-0.5 text-[9px] font-bold text-white"
                    style={`background-color:${field.signed ? '#059669' : color}`}
                  >
                    {field.fieldKind === 'CFR_PART_21_SIGNATURE' ? 'CFR 21 SIG' : field.fieldKind}{slotBadge ? ` · ${slotBadge}` : ''}
                  </span>
                  {#if mode === 'edit' && isSelected}
                    <button
                      type="button"
                      onpointerdown={(e) => e.stopPropagation()}
                      onclick={(e) => {
                        e.stopPropagation();
                        onDeleteField?.(field.id);
                      }}
                      class="rounded bg-white/90 p-0.5 text-rose-600 hover:bg-rose-50"
                      title="Delete field"
                    >
                      <Trash2 class="h-3 w-3" />
                    </button>
                  {/if}
                </div>

                <div class="truncate font-mono text-[10px] font-semibold text-slate-800">
                  {field.fieldName}
                </div>

                {#if mode === 'edit'}
                  <!-- Corner resize handle -->
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div
                    onpointerdown={(e) => startResizeField(e, field)}
                    class="absolute right-0 bottom-0 h-3 w-3 cursor-nwse-resize rounded-tl bg-slate-800/70 hover:bg-blue-600"
                    title="Resize"
                  ></div>
                {/if}
              </div>
            {/if}
          {/each}
        </div>

        {#if loading}
          <div class="absolute inset-0 flex items-center justify-center bg-white/70 text-xs font-medium text-slate-600">
            Rendering PDF...
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>
