export interface WishlistItem {
  id?: string;
  destinationSlug: string;
  destinationName: string;
  regionLabel: string;
  imageUrl: string;
  notes?: string;
  createdAt?: string;
}

export type FamilyAgeGroup = "Adult" | "Child" | "Infant" | "Senior";

export interface FamilyMemberRecord {
  id: string;
  customerId: string;
  fullName: string;
  relation: string;
  ageGroup: FamilyAgeGroup;
  isPrimarySelf: boolean;
  dietaryNotes: string;
  accessibilityNotes: string;
  createdAt: string;
}

export interface BoardDestinationItem {
  slug: string;
  name: string;
  regionLabel: string;
  imageUrl: string;
}

export interface FamilyBoardVote {
  id: string;
  boardId: string;
  destinationSlug: string;
  voterName: string;
  reaction: "love" | "maybe";
  comment: string;
  createdAt: string;
}

export interface FamilyDecisionBoard {
  id: string;
  customerId: string;
  shareToken: string;
  title: string;
  items: BoardDestinationItem[];
  selectedMemberIds: string[];
  isActive: boolean;
  createdAt: string;
  votes?: FamilyBoardVote[];
}

export interface CustomerEnquirySummary {
  id: string;
  source: "trip" | "lead";
  referenceId: string;
  destination: string;
  stage: string;
  travelMonth?: string;
  nights?: number;
  partySummary?: string;
  createdAt: string;
}
