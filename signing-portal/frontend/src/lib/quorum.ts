import type { DocumentField, EnvelopeSigner, SigningStep } from './types';

export interface FieldAssignee {
  key: string;
  kind: 'signer' | 'slot';
  label: string;
  shortLabel: string;
  color: string;
  signingOrder: number;
  signerId?: string;
  quorumOrder?: number;
  slotIndex?: number;
}

const SLOT_COLORS = ['#4F46E5', '#0891B2', '#9333EA', '#EA580C'];

export function isQuorumStep(step?: SigningStep | null): boolean {
  return Boolean(step && step.quorumRequired > 0 && step.quorumRequired < step.totalSigners);
}

export function slotColor(order: number, slotIndex: number): string {
  const idx = Math.abs((order - 1) * 3 + (slotIndex - 1)) % SLOT_COLORS.length;
  return SLOT_COLORS[idx];
}

export function quorumSlotKey(order: number, slotIndex: number): string {
  return `quorum:${order}:${slotIndex}`;
}

export function fieldAssigneeKey(
  f: Pick<DocumentField, 'signerId' | 'quorumOrder' | 'slotIndex'>,
): string {
  if (f.quorumOrder && f.quorumOrder > 0 && f.slotIndex && f.slotIndex > 0) {
    return quorumSlotKey(f.quorumOrder, f.slotIndex);
  }
  return f.signerId || '';
}

export function buildFieldAssignees(
  signers: EnvelopeSigner[],
  signingSteps?: SigningStep[],
): FieldAssignee[] {
  const stepByOrder = new Map<number, SigningStep>();
  for (const st of signingSteps || []) {
    stepByOrder.set(st.signingOrder, st);
  }

  const orders = Array.from(new Set(signers.map((s) => s.signingOrder))).sort((a, b) => a - b);
  const assignees: FieldAssignee[] = [];

  for (const ord of orders) {
    const st = stepByOrder.get(ord);
    if (isQuorumStep(st) && st) {
      for (let slot = 1; slot <= st.quorumRequired; slot++) {
        assignees.push({
          key: quorumSlotKey(ord, slot),
          kind: 'slot',
          label: `Step ${ord} · Quorum Slot ${slot} of ${st.quorumRequired} (any ${st.quorumRequired}/${st.totalSigners})`,
          shortLabel: `S${ord}·Slot ${slot}`,
          color: slotColor(ord, slot),
          signingOrder: ord,
          quorumOrder: ord,
          slotIndex: slot,
        });
      }
    } else {
      for (const s of signers.filter((x) => x.signingOrder === ord)) {
        assignees.push({
          key: s.id,
          kind: 'signer',
          label: `#${s.signingOrder} — ${s.displayName}`,
          shortLabel: s.displayName.replace('Mock ', ''),
          color: s.color,
          signingOrder: ord,
          signerId: s.id,
        });
      }
    }
  }

  return assignees;
}

export function findNextUnclaimedSlot(
  fields: DocumentField[],
  order: number,
  quorumRequired: number,
): number {
  for (let slot = 1; slot <= quorumRequired; slot++) {
    const hasUnsigned = fields.some(
      (f) => f.quorumOrder === order && f.slotIndex === slot && !f.signed,
    );
    if (hasUnsigned) return slot;
  }
  return 0;
}
