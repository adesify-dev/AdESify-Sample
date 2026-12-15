<script lang="ts">
  import { Eraser, Sparkles, Upload } from 'lucide-svelte';

  interface Props {
    value: string;
    signerName: string;
    cfrMode?: boolean;
    reason?: string;
    timezoneLabel?: string;
    onChange: (dataUri: string) => void;
  }

  let {
    value = '',
    signerName,
    cfrMode = false,
    reason = 'Reviewed and Approved',
    timezoneLabel = 'UTC',
    onChange,
  }: Props = $props();

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let drawing = $state(false);
  let lastPt = $state<{ x: number; y: number } | null>(null);

  function getPos(e: PointerEvent): { x: number; y: number } {
    const c = canvasEl!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  }

  function onPointerDown(e: PointerEvent) {
    if (!canvasEl) return;
    canvasEl.setPointerCapture(e.pointerId);
    drawing = true;
    lastPt = getPos(e);
  }

  function onPointerMove(e: PointerEvent) {
    if (!drawing || !canvasEl || !lastPt) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    const pt = getPos(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPt.x, lastPt.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPt = pt;
  }

  function onPointerUp() {
    if (!drawing || !canvasEl) return;
    drawing = false;
    lastPt = null;
    onChange(canvasEl.toDataURL('image/png'));
  }

  function clearCanvas() {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    ctx?.clearRect(0, 0, canvasEl.width, canvasEl.height);
    onChange('');
  }

  let canvasWidth = $derived(cfrMode ? 240 : 300);
  let canvasHeight = $derived(cfrMode ? 120 : 86);

  function generateSampleSignature() {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    // Draw clean dark-ink stylized signature + signer name fitted inside canvas bounds
    ctx.save();
    ctx.fillStyle = '#0f172a';
    const fontSize = cfrMode ? 24 : 30;
    ctx.font = `italic ${fontSize}px Georgia, "Times New Roman", serif`;
    ctx.textBaseline = 'middle';
    const shortName = signerName.replace(/^EC\s+|^RSA\s+/i, '');
    const maxTextW = canvasEl.width - 28;
    ctx.fillText(shortName, 14, canvasEl.height / 2 - 6, maxTextW);

    // Underline flourish
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, canvasEl.height / 2 + 16);
    ctx.bezierCurveTo(
      canvasEl.width * 0.32,
      canvasEl.height / 2 + 10,
      canvasEl.width * 0.65,
      canvasEl.height / 2 + 22,
      canvasEl.width - 16,
      canvasEl.height / 2 + 12,
    );
    ctx.stroke();
    ctx.restore();

    onChange(canvasEl.toDataURL('image/png'));
  }

  function handleUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (canvasEl && dataUrl) {
        const img = new Image();
        img.onload = () => {
          const ctx = canvasEl!.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, canvasEl!.width, canvasEl!.height);
          const ratio = Math.min(canvasEl!.width / img.width, canvasEl!.height / img.height);
          const w = img.width * ratio;
          const h = img.height * ratio;
          ctx.drawImage(img, (canvasEl!.width - w) / 2, (canvasEl!.height - h) / 2, w, h);
          // Re-export from the 2:1 canvas in CFR mode so wide images never overlap right-side text
          onChange(cfrMode ? canvasEl!.toDataURL('image/png') : dataUrl);
        };
        img.src = dataUrl;
      } else {
        onChange(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  }
</script>

<div class="space-y-2.5">
  <div class="flex flex-wrap items-center justify-between gap-1.5">
    <span class="text-[11px] text-[#57534E]">Draw, upload PNG, or auto-generate</span>
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        onclick={generateSampleSignature}
        class="portal-btn-primary inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium"
      >
        <Sparkles class="h-3 w-3" /> Auto Sign
      </button>
      <label class="portal-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium">
        <Upload class="h-3 w-3" /> Upload
        <input type="file" accept="image/png,image/jpeg" onchange={handleUpload} class="hidden" />
      </label>
      <button
        type="button"
        onclick={clearCanvas}
        class="portal-btn-secondary inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#57534E]"
      >
        <Eraser class="h-3 w-3" /> Clear
      </button>
    </div>
  </div>

  <canvas
    bind:this={canvasEl}
    width={canvasWidth}
    height={canvasHeight}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    class={cfrMode
      ? 'aspect-[2/1] w-full max-w-[240px] touch-none rounded-lg border border-dashed border-[#D3CEC4] bg-white cursor-crosshair'
      : 'h-[86px] w-full touch-none rounded-lg border border-dashed border-[#D3CEC4] bg-white cursor-crosshair'}
  ></canvas>

  {#if cfrMode}
    <div class="rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-2.5">
      <div class="mb-1.5 flex items-center justify-between font-mono text-[10px] text-[#57534E]">
        <span>CFR 21 PART 11 MANIFESTATION</span>
        <span class="text-[#1D4ED8]">255:60</span>
      </div>
      <div class="grid grid-cols-2 items-center gap-2 rounded-md border border-[#E6E3DC] bg-white p-2">
        <div class="flex h-12 items-center justify-center overflow-hidden rounded bg-[#FAF9F6]">
          {#if value}
            <img src={value} alt="Signature preview" class="max-h-11 object-contain" />
          {:else}
            <span class="text-[10px] text-[#8A847B]">Draw above</span>
          {/if}
        </div>
        <div class="space-y-0.5 text-[10px] leading-tight text-[#57534E]">
          <div class="font-semibold text-[#111318]">{signerName}</div>
          <div class="font-mono text-[9px] text-[#8A847B]">
            {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} · {timezoneLabel}
          </div>
          <div class="line-clamp-2">Reason: {reason || 'Reviewed and Approved'}</div>
        </div>
      </div>
    </div>
  {/if}
</div>
