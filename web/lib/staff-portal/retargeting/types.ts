export type RetargetingReason =
  | "dormancy_9_14m"
  | "anniversary_milestone"
  | "seasonal_match"
  | "unconverted_45d";

export type RetargetingSegmentTag =
  | "Repeat Traveller"
  | "Raahi Pass/Club"
  | "Past Enquiry";

export type RetargetingOutreachStatus =
  | "pending"
  | "contacted"
  | "snoozed_30d"
  | "do_not_contact";

export interface RetargetingCandidate {
  clientKey: string;
  customerName: string;
  mobileE164: string | null;
  email: string | null;
  segmentTag: RetargetingSegmentTag;
  retargetingReason: RetargetingReason;
  retargetingReasonLabel: string;
  lastDestination: string;
  lastTravelWindow: string;
  dealReferenceId: string | null;
  status: RetargetingOutreachStatus;
  snoozedUntil: string | null;
  lastOutreachChannel: "whatsapp" | "email" | null;
  lastOutreachBy: string | null;
  lastOutreachAt: string | null;
  notes: string;
}

export interface RetargetingOutreachRecord {
  client_key: string;
  status: RetargetingOutreachStatus;
  snoozed_until: string | null;
  last_outreach_channel: "whatsapp" | "email" | null;
  last_outreach_by: string | null;
  last_outreach_at: string | null;
  notes: string;
}
