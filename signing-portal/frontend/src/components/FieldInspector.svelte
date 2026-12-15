<script lang="ts">
  import { Plus, Trash2 } from 'lucide-svelte';
  import { fieldAssigneeKey, type FieldAssignee } from '../lib/quorum';
  import type { DocumentField, FieldOptionConfig } from '../lib/types';

  interface Props {
    field: DocumentField | null;
    assignees: FieldAssignee[];
    onChange: (updated: DocumentField) => void;
    onDelete: (fieldId: string) => void;
  }

  let { field, assignees, onChange, onDelete }: Props = $props();

  function patch(partial: Partial<DocumentField>) {
    if (!field) return;
    onChange({ ...field, ...partial });
  }

  function patchConfig(partial: Record<string, unknown>) {
    if (!field) return;
    onChange({
      ...field,
      config: { ...field.config, ...partial },
    });
  }

  function addOption() {
    if (!field) return;
    const opts: FieldOptionConfig[] = [...(field.config.options || [])];
    const nextIdx = opts.length + 1;
    opts.push({
      label: `Option ${nextIdx}`,
      value: `option_${nextIdx}`,
      page: field.page,
      x: field.x,
      y: field.y + (opts.length * 26),
      width: 90,
      height: 20,
    });
    patchConfig({ options: opts });
  }

  function updateOption(idx: number, key: keyof FieldOptionConfig, val: string | number) {
    if (!field) return;
    const opts = [...(field.config.options || [])];
    const nextOpt: FieldOptionConfig = { ...opts[idx], [key]: val };
    if (key === 'label' && typeof val === 'string' && field.fieldKind === 'RADIO') {
      const minW = Math.ceil(28 + val.length * 6.5);
      if ((nextOpt.width || 0) < minW) {
        nextOpt.width = minW;
      }
    }
    opts[idx] = nextOpt;
    patchConfig({ options: opts });
  }

  function removeOption(idx: number) {
    if (!field) return;
    const opts = (field.config.options || []).filter((_, i) => i !== idx);
    patchConfig({ options: opts });
  }
</script>

{#if !field}
  <div class="rounded-xl border border-dashed border-[#D3CEC4] bg-[#FAF9F6] p-5 text-center text-xs text-[#8A847B]">
    Select a field on the document to edit its properties, signer assignment, or geometry.
  </div>
{:else}
  <div class="portal-surface space-y-3.5 rounded-xl p-4 text-xs">
    <div class="flex items-center justify-between border-b border-[#EFECE6] pb-2.5">
      <span class="font-mono text-[11px] font-semibold text-[#111318]">
        {field.fieldKind === 'CFR_PART_21_SIGNATURE' ? 'CFR_21_SIGNATURE' : field.fieldKind}
      </span>
      <button
        type="button"
        onclick={() => onDelete(field.id)}
        class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-rose-600 transition hover:bg-rose-50"
      >
        <Trash2 class="h-3 w-3" /> Remove
      </button>
    </div>

    <div>
      <label class="mb-1 block text-[11px] font-medium text-[#57534E]">Field Name</label>
      <input
        type="text"
        value={field.fieldName}
        oninput={(e) => patch({ fieldName: e.currentTarget.value })}
        class="portal-input w-full rounded-lg px-2.5 py-1.5 font-mono text-xs"
      />
    </div>

    <div>
      <label class="mb-1 block text-[11px] font-medium text-[#57534E]">Assigned Signer / Quorum Slot</label>
      <select
        value={fieldAssigneeKey(field)}
        onchange={(e) => {
          const picked = assignees.find((a) => a.key === e.currentTarget.value);
          if (!picked) return;
          if (picked.kind === 'slot') {
            patch({
              signerId: undefined,
              quorumOrder: picked.quorumOrder,
              slotIndex: picked.slotIndex,
            });
          } else {
            patch({
              signerId: picked.signerId,
              quorumOrder: undefined,
              slotIndex: undefined,
            });
          }
        }}
        class="portal-input w-full rounded-lg px-2.5 py-1.5 text-xs"
      >
        {#each assignees as a}
          <option value={a.key}>
            {a.label}
          </option>
        {/each}
      </select>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <div>
        <label class="mb-0.5 block text-[10px] font-medium text-[#8A847B]">X (pt)</label>
        <input
          type="number"
          value={field.x}
          oninput={(e) => patch({ x: Number(e.currentTarget.value) })}
          class="portal-input w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums"
        />
      </div>
      <div>
        <label class="mb-0.5 block text-[10px] font-medium text-[#8A847B]">Y (pt)</label>
        <input
          type="number"
          value={field.y}
          oninput={(e) => patch({ y: Number(e.currentTarget.value) })}
          class="portal-input w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums"
        />
      </div>
      {#if field.fieldKind !== 'RADIO'}
        {@const isCfr = field.fieldKind === 'CFR_PART_21_SIGNATURE'}
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#8A847B]">Width (pt)</label>
          <input
            type="number"
            min={isCfr ? 170 : 18}
            value={field.width}
            oninput={(e) => {
              const nw = Math.max(isCfr ? 170 : 18, Number(e.currentTarget.value));
              if (isCfr) {
                patch({ width: nw, height: Math.round(nw / (255 / 60)) });
              } else {
                patch({ width: nw });
              }
            }}
            class="portal-input w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums"
          />
        </div>
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#8A847B]">Height (pt)</label>
          <input
            type="number"
            min={isCfr ? 40 : 16}
            value={field.height}
            oninput={(e) => {
              const nh = Math.max(isCfr ? 40 : 16, Number(e.currentTarget.value));
              if (isCfr) {
                patch({ width: Math.round(nh * (255 / 60)), height: nh });
              } else {
                patch({ height: nh });
              }
            }}
            class="portal-input w-full rounded-md px-2 py-1 font-mono text-xs tabular-nums"
          />
        </div>
        {#if isCfr}
          <div class="col-span-2 text-[10px] text-[#57534E]">
            Locked 255:60 ratio — image and typography scale proportionally.
          </div>
        {/if}
      {/if}
    </div>

    {#if field.fieldKind === 'CFR_PART_21_SIGNATURE'}
      <div class="space-y-2.5 border-t border-[#EFECE6] pt-3">
        <div class="text-[11px] font-semibold text-[#111318]">CFR 21 Part 11 Manifestation</div>
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Default Reason</label>
          <input
            type="text"
            value={field.config.defaultReason || 'Reviewed and Approved'}
            oninput={(e) => patchConfig({ defaultReason: e.currentTarget.value })}
            class="portal-input w-full rounded-md px-2 py-1 text-xs"
          />
        </div>
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Timezone Label</label>
          <input
            type="text"
            value={field.config.timezoneLabel || 'UTC'}
            oninput={(e) => patchConfig({ timezoneLabel: e.currentTarget.value })}
            class="portal-input w-full rounded-md px-2 py-1 text-xs"
          />
        </div>
        <div class="rounded-lg border border-dashed border-[#D3CEC4] bg-[#FAF9F6] p-2.5 text-[10px]">
          <div class="grid grid-cols-2 items-center gap-2">
            <div class="flex h-10 items-center justify-center rounded bg-white font-serif italic text-[#8A847B] ring-1 ring-[#E6E3DC]">
              Signature PNG
            </div>
            <div class="space-y-0.5 leading-tight text-[#57534E]">
              <div class="font-mono font-semibold text-[#111318]">{'{{cert:cn}}'}</div>
              <div class="font-mono text-[9px]">{'{{date:dd MMM yyyy HH:mm}}'} {field.config.timezoneLabel || 'UTC'}</div>
              <div class="truncate">Reason: {field.config.defaultReason || 'Reviewed and Approved'}</div>
            </div>
          </div>
        </div>
      </div>
    {:else if field.fieldKind === 'TEXT'}
      {@const textPresets = [
        { label: 'Signer Name (Cert CN)', value: '{{cert:cn}}' },
        { label: 'Signing Date (dd MMM yyyy)', value: '{{date:dd MMM yyyy}}' },
        { label: 'Signing Date & Time (UTC)', value: '{{date:dd MMM yyyy HH:mm}} UTC' },
        { label: 'ISO Date (yyyy-MM-dd)', value: '{{date:yyyy-MM-dd}}' },
      ]}
      {@const matchedPreset = textPresets.find((p) => p.value === (field.config.placeholder || ''))?.value || '__custom__'}
      <div class="space-y-2.5 border-t border-[#EFECE6] pt-3">
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Dynamic Value Preset</label>
          <select
            value={matchedPreset}
            onchange={(e) => {
              const v = e.currentTarget.value;
              if (v !== '__custom__') {
                patchConfig({ placeholder: v });
              }
            }}
            class="portal-input w-full rounded-md px-2 py-1 text-xs"
          >
            <option value="__custom__">Custom Text</option>
            {#each textPresets as p}
              <option value={p.value}>{p.label}</option>
            {/each}
          </select>
        </div>
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Default / Placeholder Text</label>
          <input
            type="text"
            value={field.config.placeholder || ''}
            placeholder={'e.g. Approved by {{cert:cn}}'}
            oninput={(e) => patchConfig({ placeholder: e.currentTarget.value })}
            class="portal-input w-full rounded-md px-2 py-1 font-mono text-xs"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Font Size</label>
            <input
              type="text"
              value={field.config.fontSize || '11'}
              oninput={(e) => patchConfig({ fontSize: e.currentTarget.value })}
              class="portal-input w-full rounded-md px-2 py-1 font-mono text-xs"
            />
          </div>
          <div class="flex items-end pb-1">
            <label class="inline-flex items-center gap-1.5 text-[11px] text-[#111318]">
              <input
                type="checkbox"
                checked={Boolean(field.config.wrap)}
                onchange={(e) => patchConfig({ wrap: e.currentTarget.checked })}
              />
              Wrap Text
            </label>
          </div>
        </div>
      </div>
    {:else if field.fieldKind === 'IMAGE'}
      <div class="border-t border-[#EFECE6] pt-3">
        <label class="inline-flex items-center gap-1.5 text-[11px] text-[#111318]">
          <input
            type="checkbox"
            checked={field.config.removeBackground !== false}
            onchange={(e) => patchConfig({ removeBackground: e.currentTarget.checked })}
          />
          Remove light background on embed
        </label>
      </div>
    {:else if field.fieldKind === 'CHECKBOX'}
      <div class="space-y-2.5 border-t border-[#EFECE6] pt-3">
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Checkbox Label</label>
          <input
            type="text"
            value={field.config.labelText ?? 'I Agree'}
            oninput={(e) => {
              const labelText = e.currentTarget.value;
              const minW = labelText ? Math.ceil(28 + labelText.length * 6.5) : 20;
              onChange({
                ...field,
                width: Math.max(field.width, minW),
                config: { ...field.config, labelText },
              });
            }}
            class="portal-input w-full rounded-md px-2 py-1 text-xs"
          />
        </div>
        <div>
          <label class="mb-0.5 block text-[10px] font-medium text-[#57534E]">Label Position</label>
          <select
            value={field.config.labelPosition || 'RIGHT'}
            onchange={(e) => patchConfig({ labelPosition: e.currentTarget.value })}
            class="portal-input w-full rounded-md px-2 py-1 text-xs"
          >
            <option value="RIGHT">RIGHT</option>
            <option value="LEFT">LEFT</option>
          </select>
        </div>
      </div>
    {:else if field.fieldKind === 'DROPDOWN' || field.fieldKind === 'RADIO'}
      <div class="space-y-2.5 border-t border-[#EFECE6] pt-3">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-medium text-[#57534E]">Options</span>
          <button
            type="button"
            onclick={addOption}
            class="portal-btn-secondary inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium"
          >
            <Plus class="h-3 w-3" /> Add
          </button>
        </div>

        <div class="space-y-1.5">
          {#each field.config.options || [] as opt, idx}
            <div class="space-y-1.5 rounded-lg border border-[#E6E3DC] bg-[#FAF9F6] p-2">
              <div class="flex items-center gap-1">
                <input
                  type="text"
                  placeholder="Label"
                  value={opt.label}
                  oninput={(e) => updateOption(idx, 'label', e.currentTarget.value)}
                  class="portal-input w-1/2 rounded px-1.5 py-0.5 text-[11px]"
                />
                <input
                  type="text"
                  placeholder="Value"
                  value={opt.value}
                  oninput={(e) => updateOption(idx, 'value', e.currentTarget.value)}
                  class="portal-input w-1/2 rounded px-1.5 py-0.5 font-mono text-[11px]"
                />
                {#if (field.config.options?.length || 0) > 1}
                  <button
                    type="button"
                    onclick={() => removeOption(idx)}
                    class="p-0.5 text-[#8A847B] hover:text-rose-600"
                  >
                    <Trash2 class="h-3 w-3" />
                  </button>
                {/if}
              </div>
              {#if field.fieldKind === 'RADIO'}
                <div class="grid grid-cols-2 gap-1.5 text-[10px]">
                  <label class="flex items-center gap-1 text-[#8A847B]">
                    X
                    <input
                      type="number"
                      value={opt.x ?? field.x}
                      oninput={(e) => updateOption(idx, 'x', Number(e.currentTarget.value))}
                      class="portal-input w-full rounded px-1.5 py-0.5 font-mono text-[#111318] tabular-nums"
                    />
                  </label>
                  <label class="flex items-center gap-1 text-[#8A847B]">
                    Y
                    <input
                      type="number"
                      value={opt.y ?? field.y + idx * 26}
                      oninput={(e) => updateOption(idx, 'y', Number(e.currentTarget.value))}
                      class="portal-input w-full rounded px-1.5 py-0.5 font-mono text-[#111318] tabular-nums"
                    />
                  </label>
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>
{/if}
