import type { FamilyMemberRecord } from "./types";

/**
 * Returns default selected member IDs for any new trip/board:
 * ONLY the primary client ("Self") is checked by default; other family members remain unchecked.
 */
export function getDefaultSelectedMemberIds(members: FamilyMemberRecord[]): string[] {
  const primary = members.find((m) => m.isPrimarySelf);
  return primary ? [primary.id] : [];
}

export function computePartyMixFromMembers(
  members: FamilyMemberRecord[],
  selectedIds: string[]
): { adults: number; children: number; seniors: number } {
  const selected = new Set(selectedIds);
  let adults = 0;
  let children = 0;
  let seniors = 0;
  for (const m of members) {
    if (!selected.has(m.id)) continue;
    if (m.ageGroup === "Child") children++;
    else if (m.ageGroup === "Senior") seniors++;
    else adults++;
  }
  return { adults, children, seniors };
}
