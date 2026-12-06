import crypto from "crypto";
import type {
  BoardDestinationItem,
  FamilyAgeGroup,
  FamilyBoardVote,
  FamilyDecisionBoard,
  FamilyMemberRecord,
  WishlistItem,
} from "./types";

export function mergeWishlistItems(
  existing: WishlistItem[],
  incoming: WishlistItem[]
): WishlistItem[] {
  const bySlug = new Map<string, WishlistItem>();
  for (const item of existing) {
    const slug = item.destinationSlug.trim().toLowerCase();
    if (slug) bySlug.set(slug, { ...item, destinationSlug: slug });
  }
  for (const item of incoming) {
    const slug = item.destinationSlug.trim().toLowerCase();
    if (slug && !bySlug.has(slug)) {
      bySlug.set(slug, { ...item, destinationSlug: slug });
    }
  }
  return Array.from(bySlug.values());
}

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

export function generateShareToken(): string {
  return crypto.randomBytes(9).toString("base64url");
}

/**
 * In-memory deterministic store for Milestone 2 TDD verification.
 */
class InMemoryCustomerJourneysStore {
  private wishlists = new Map<string, WishlistItem[]>();
  private familyMembers = new Map<string, FamilyMemberRecord[]>();
  private boards = new Map<string, FamilyDecisionBoard>();
  private votes = new Map<string, FamilyBoardVote[]>();

  reset() {
    this.wishlists.clear();
    this.familyMembers.clear();
    this.boards.clear();
    this.votes.clear();
  }

  addWishlist(customerId: string, item: WishlistItem): WishlistItem[] {
    const current = this.wishlists.get(customerId) ?? [];
    const merged = mergeWishlistItems(current, [item]);
    this.wishlists.set(customerId, merged);
    return merged;
  }

  mergeGuestWishlist(customerId: string, guestItems: WishlistItem[]): WishlistItem[] {
    const current = this.wishlists.get(customerId) ?? [];
    const merged = mergeWishlistItems(current, guestItems);
    this.wishlists.set(customerId, merged);
    return merged;
  }

  ensurePrimarySelfMember(customerId: string, clientName: string): FamilyMemberRecord {
    const list = this.familyMembers.get(customerId) ?? [];
    const existing = list.find((m) => m.isPrimarySelf);
    if (existing) return existing;
    const primary: FamilyMemberRecord = {
      id: crypto.randomUUID(),
      customerId,
      fullName: clientName,
      relation: "Self",
      ageGroup: "Adult",
      isPrimarySelf: true,
      dietaryNotes: "",
      accessibilityNotes: "",
      createdAt: new Date().toISOString(),
    };
    this.familyMembers.set(customerId, [primary, ...list]);
    return primary;
  }

  addFamilyMember(params: {
    customerId: string;
    fullName: string;
    relation: string;
    ageGroup: FamilyAgeGroup;
  }): FamilyMemberRecord {
    const list = this.familyMembers.get(params.customerId) ?? [];
    const member: FamilyMemberRecord = {
      id: crypto.randomUUID(),
      customerId: params.customerId,
      fullName: params.fullName.trim(),
      relation: params.relation.trim() || "Family",
      ageGroup: params.ageGroup,
      isPrimarySelf: false,
      dietaryNotes: "",
      accessibilityNotes: "",
      createdAt: new Date().toISOString(),
    };
    this.familyMembers.set(params.customerId, [...list, member]);
    return member;
  }

  getFamilyMembers(customerId: string): FamilyMemberRecord[] {
    return this.familyMembers.get(customerId) ?? [];
  }

  createBoard(params: {
    customerId: string;
    title: string;
    items: BoardDestinationItem[];
    selectedMemberIds?: string[];
  }): FamilyDecisionBoard {
    if (params.items.length < 2 || params.items.length > 3) {
      throw new Error("board_requires_2_to_3_destinations");
    }
    const members = this.getFamilyMembers(params.customerId);
    const selectedMemberIds =
      params.selectedMemberIds && params.selectedMemberIds.length > 0
        ? params.selectedMemberIds
        : getDefaultSelectedMemberIds(members);

    const board: FamilyDecisionBoard = {
      id: crypto.randomUUID(),
      customerId: params.customerId,
      shareToken: generateShareToken(),
      title: params.title.trim(),
      items: params.items,
      selectedMemberIds,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    this.boards.set(board.shareToken, board);
    return board;
  }

  voteOnBoard(params: {
    shareToken: string;
    destinationSlug: string;
    voterName: string;
    voterSessionKey: string;
    reaction: "love" | "maybe";
    comment?: string;
  }): FamilyBoardVote[] {
    const board = this.boards.get(params.shareToken);
    if (!board || !board.isActive) throw new Error("board_not_found");
    const existing = this.votes.get(board.id) ?? [];
    const filtered = existing.filter(
      (v) =>
        !(
          v.destinationSlug === params.destinationSlug &&
          v.comment !== undefined &&
          (v as FamilyBoardVote & { voterSessionKey?: string }).voterSessionKey === params.voterSessionKey
        )
    );
    const vote: FamilyBoardVote & { voterSessionKey?: string } = {
      id: crypto.randomUUID(),
      boardId: board.id,
      destinationSlug: params.destinationSlug,
      voterName: params.voterName.trim(),
      reaction: params.reaction,
      comment: params.comment?.trim() || "",
      createdAt: new Date().toISOString(),
      voterSessionKey: params.voterSessionKey,
    };
    const next = [...filtered, vote];
    this.votes.set(board.id, next);
    return next;
  }
}

export const customerJourneysTestStore = new InMemoryCustomerJourneysStore();
