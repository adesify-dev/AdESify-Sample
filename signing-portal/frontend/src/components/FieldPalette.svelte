<script lang="ts">
  import {
    CheckSquare,
    ChevronDownSquare,
    CircleDot,
    Image as ImageIcon,
    PenTool,
    Plus,
    ShieldCheck,
    Type,
  } from 'lucide-svelte';
  import type { FieldKind } from '../lib/types';

  interface Props {
    activeTool: FieldKind | null;
    onSelectTool: (kind: FieldKind | null) => void;
    onQuickAdd: (kind: FieldKind) => void;
  }

  let { activeTool, onSelectTool, onQuickAdd }: Props = $props();

  const compositeTool = {
    kind: 'CFR_PART_21_SIGNATURE' as FieldKind,
    label: 'CFR 21 Part 11 Signature',
    desc: 'Signature image, CN, timestamp & reason',
  };

  const rawTools: Array<{ kind: FieldKind; label: string; desc: string }> = [
    { kind: 'SIGNATURE', label: 'Signature', desc: 'Cryptographic signature box' },
    { kind: 'TEXT', label: 'Text', desc: 'Text or {{cert:cn}} / {{date}}' },
    { kind: 'IMAGE', label: 'Image / Stamp', desc: 'PNG or JPG visual stamp' },
    { kind: 'CHECKBOX', label: 'Checkbox', desc: 'Consent toggle with label' },
    { kind: 'RADIO', label: 'Radio Group', desc: 'Mutually exclusive options' },
    { kind: 'DROPDOWN', label: 'Dropdown', desc: 'Selectable option list' },
  ];

  function handleDragStart(e: DragEvent, kind: FieldKind) {
    e.dataTransfer?.setData('application/x-adesify-field', kind);
    onSelectTool(kind);
  }
</script>

<div class="space-y-4">
  <div>
    <div class="mb-2 flex items-center justify-between">
      <span class="text-[11px] font-medium text-[#57534E]">Composite Manifestation</span>
      <span class="font-mono text-[10px] text-[#1D4ED8]">21 CFR Pt. 11</span>
    </div>

    <div
      role="button"
      tabindex="0"
      draggable="true"
      ondragstart={(e) => handleDragStart(e, compositeTool.kind)}
      onclick={() => onSelectTool(activeTool === compositeTool.kind ? null : compositeTool.kind)}
      ondblclick={() => onQuickAdd(compositeTool.kind)}
      onkeydown={(e) => e.key === 'Enter' && onQuickAdd(compositeTool.kind)}
      class={`group cursor-pointer rounded-lg border p-3 transition ${
        activeTool === compositeTool.kind
          ? 'border-[#111318] bg-[#111318] text-white shadow-sm'
          : 'border-[#E6E3DC] border-l-[3px] border-l-[#1D4ED8] bg-[#FAF9F6] text-[#111318] hover:border-[#D3CEC4] hover:bg-white'
      }`}
    >
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-start gap-2 min-w-0">
          <ShieldCheck
            class={`mt-0.5 h-4 w-4 shrink-0 ${
              activeTool === compositeTool.kind ? 'text-blue-300' : 'text-[#1D4ED8]'
            }`}
          />
          <div class="min-w-0">
            <div class="text-xs font-semibold leading-snug">{compositeTool.label}</div>
            <div
              class={`mt-0.5 text-[11px] leading-snug ${
                activeTool === compositeTool.kind ? 'text-white/70' : 'text-[#57534E]'
              }`}
            >
              {compositeTool.desc}
            </div>
          </div>
        </div>
        <button
          type="button"
          onclick={(e) => {
            e.stopPropagation();
            onQuickAdd(compositeTool.kind);
          }}
          title="Quick add to page 1"
          class={`shrink-0 rounded-md p-1 transition ${
            activeTool === compositeTool.kind
              ? 'bg-white/15 text-white hover:bg-white/25'
              : 'bg-white text-[#111318] ring-1 ring-[#E6E3DC] hover:bg-[#EFECE6]'
          }`}
        >
          <Plus class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  </div>

  <div class="border-t border-[#EFECE6] pt-3">
    <div class="mb-2 text-[11px] font-medium text-[#57534E]">Standard Fields</div>

    <div class="space-y-1">
      {#each rawTools as tool}
        {@const selected = activeTool === tool.kind}
        <div
          role="button"
          tabindex="0"
          draggable="true"
          ondragstart={(e) => handleDragStart(e, tool.kind)}
          onclick={() => onSelectTool(selected ? null : tool.kind)}
          ondblclick={() => onQuickAdd(tool.kind)}
          onkeydown={(e) => e.key === 'Enter' && onQuickAdd(tool.kind)}
          class={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
            selected
              ? 'border-[#111318] bg-[#111318] text-white'
              : 'border-transparent bg-transparent text-[#111318] hover:border-[#E6E3DC] hover:bg-[#FAF9F6]'
          }`}
        >
          <div class="flex min-w-0 items-center gap-2.5">
            <div
              class={`shrink-0 ${
                selected ? 'text-white/90' : 'text-[#57534E]'
              }`}
            >
              {#if tool.kind === 'SIGNATURE'}
                <PenTool class="h-3.5 w-3.5" />
              {:else if tool.kind === 'TEXT'}
                <Type class="h-3.5 w-3.5" />
              {:else if tool.kind === 'IMAGE'}
                <ImageIcon class="h-3.5 w-3.5" />
              {:else if tool.kind === 'CHECKBOX'}
                <CheckSquare class="h-3.5 w-3.5" />
              {:else if tool.kind === 'RADIO'}
                <CircleDot class="h-3.5 w-3.5" />
              {:else}
                <ChevronDownSquare class="h-3.5 w-3.5" />
              {/if}
            </div>
            <div class="min-w-0">
              <div class="truncate text-xs font-medium">{tool.label}</div>
              <div
                class={`truncate text-[10px] ${
                  selected ? 'text-white/65' : 'text-[#8A847B]'
                }`}
              >
                {tool.desc}
              </div>
            </div>
          </div>

          <button
            type="button"
            onclick={(e) => {
              e.stopPropagation();
              onQuickAdd(tool.kind);
            }}
            title="Quick add to page 1"
            class={`shrink-0 rounded-md p-1 transition ${
              selected
                ? 'bg-white/15 text-white hover:bg-white/25'
                : 'text-[#8A847B] hover:bg-[#EFECE6] hover:text-[#111318]'
            }`}
          >
            <Plus class="h-3.5 w-3.5" />
          </button>
        </div>
      {/each}
    </div>
  </div>
</div>
