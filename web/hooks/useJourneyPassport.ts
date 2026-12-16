"use client";
/* Session hydration intentionally updates local React state once after browser storage is available. */
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useReducer, useRef, useState } from "react";

import { companionOptions, dreamJourneyOptions, journeyMomentIndex, journeyMoments, timingOptions, travelStyleOptions } from "@/config/journey-passport.config";
import { isSelectedDestination, MAX_PREFERRED_DESTINATIONS, type SelectedDestination } from "@/lib/geo-validation";
import { sanitizeGetawayDescription } from "@/lib/journey-passport/getaway-description";
import { createInitialJourneyPassportState } from "@/lib/journey-passport/entry-context";
import { sanitizeTravellerName } from "@/lib/journey-passport/traveller-name";
import { isJourneyEntryDestinationTheme, isJourneyEntryExperience, isJourneyEntryInspiration, isJourneyFeeling, JOURNEY_PASSPORT_SCHEMA_VERSION, type JourneyMomentId, type JourneyPassportDraft, type JourneyPassportEntryContext, type JourneyPassportState } from "@/types/journey-passport.types";

export const JOURNEY_PASSPORT_SESSION_KEY = "smv:journey-passport:v1";
export const JOURNEY_PASSPORT_LOCAL_KEY = "smv_passport_draft_v1";
export const JOURNEY_PASSPORT_DRAFT_PREFIX = "smv_journey_draft_";
export const JOURNEY_PASSPORT_ENTRY_KEY = "smv:journey-passport:entry:v1";
const MAX_DRAFT_AGE = 24 * 60 * 60 * 1000;

export function getJourneyDraftStorageKey(userId?: string | null): string {
  return userId ? `${JOURNEY_PASSPORT_DRAFT_PREFIX}${userId}` : `${JOURNEY_PASSPORT_DRAFT_PREFIX}guest`;
}

export function getJourneySessionStorageKey(userId?: string | null): string {
  return userId ? `${JOURNEY_PASSPORT_SESSION_KEY}:${userId}` : `${JOURNEY_PASSPORT_SESSION_KEY}:guest`;
}

export function purgeAllJourneyPassportDrafts(): void {
  if (typeof window === "undefined") return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (
          key &&
          (key.startsWith(JOURNEY_PASSPORT_DRAFT_PREFIX) ||
            key.startsWith(JOURNEY_PASSPORT_SESSION_KEY) ||
            key === JOURNEY_PASSPORT_LOCAL_KEY ||
            key === JOURNEY_PASSPORT_ENTRY_KEY)
        ) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
    } catch {
      /* ignore storage access errors */
    }
  }
}

export function hasValidScopedJourneyDraft(userId?: string | null): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw =
      localStorage.getItem(getJourneyDraftStorageKey(userId)) ??
      sessionStorage.getItem(getJourneySessionStorageKey(userId));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      completedSteps?: number;
      hasUserInput?: boolean;
      state?: {
        currentMoment?: string;
        completion?: string;
        name?: string;
        companion?: string;
        dreamJourney?: string;
        timing?: string;
        travelStyles?: string[];
        preferredDestinations?: unknown[];
        getawayDescription?: string;
      };
    };
    if (
      parsed?.state?.completion !== "idle" ||
      !parsed.state?.currentMoment ||
      parsed.state.currentMoment === "welcome" ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > MAX_DRAFT_AGE
    ) {
      return false;
    }
    const hasProgress =
      (typeof parsed.completedSteps === "number" && parsed.completedSteps >= 1) ||
      Boolean(parsed.hasUserInput);
    if (!hasProgress) return false;
    const s = parsed.state;
    const hasFields = Boolean(
      s.name?.trim() ||
        s.companion ||
        s.dreamJourney ||
        s.timing ||
        (Array.isArray(s.travelStyles) && s.travelStyles.length > 0) ||
        (Array.isArray(s.preferredDestinations) && s.preferredDestinations.length > 0) ||
        s.getawayDescription?.trim()
    );
    return hasFields;
  } catch {
    return false;
  }
}

type UpdateValue = Partial<Pick<JourneyPassportState, "name" | "companion" | "dreamJourney" | "timing" | "startDate" | "endDate" | "preferredDestinations" | "getawayDescription" | "departureCity" | "mobile" | "journeyReference">>;
type Action =
  | { type: "update"; value: UpdateValue }
  | { type: "prefill"; value: UpdateValue }
  | { type: "toggle-style"; value: string }
  | { type: "go-to"; value: JourneyMomentId; direction: "forward" | "backward" }
  | { type: "set-completion"; value: JourneyPassportState["completion"] }
  | { type: "restore"; value: JourneyPassportState }
  | { type: "reset"; value: JourneyPassportEntryContext };

const touched = (state: JourneyPassportState) => ({ ...state, updatedAt: Date.now() });
function reducer(state: JourneyPassportState, action: Action): JourneyPassportState {
  switch (action.type) {
    case "update": return touched({ ...state, ...action.value });
    case "prefill": return { ...state, ...action.value };
    case "toggle-style": { const selected = state.travelStyles.includes(action.value); if (!selected && state.travelStyles.length >= 3) return state; return touched({ ...state, travelStyles: selected ? state.travelStyles.filter((value) => value !== action.value) : [...state.travelStyles, action.value] }); }
    case "go-to": return touched({ ...state, currentMoment: action.value, navigationDirection: action.direction, visitedMoments: state.visitedMoments.includes(action.value) ? state.visitedMoments : [...state.visitedMoments, action.value] });
    case "set-completion": return touched({ ...state, completion: action.value });
    case "restore": return action.value;
    case "reset": return createInitialJourneyPassportState(action.value);
  }
}

const allowed = (options: { value: string }[]) => new Set(options.map((option) => option.value));
const companionValues = allowed(companionOptions);
const dreamValues = allowed(dreamJourneyOptions);
const styleValues = allowed(travelStyleOptions);
const timingValues = allowed(timingOptions);
const momentValues = new Set(journeyMoments.map((moment) => moment.id));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function sanitiseEntryContext(value: unknown): JourneyPassportEntryContext {
  if (!isRecord(value)) return {};

  return {
    ...(isJourneyFeeling(value.feeling) ? { feeling: value.feeling } : {}),
    ...(isJourneyEntryExperience(value.experience) ? { experience: value.experience } : {}),
    ...(isJourneyEntryInspiration(value.inspiration) ? { inspiration: value.inspiration } : {}),
    ...(typeof value.destination === "string" ? { destination: value.destination.slice(0, 100) } : {}),
    ...(isJourneyEntryDestinationTheme(value.destinationTheme) ? { destinationTheme: value.destinationTheme } : {}),
    ...(value.source === "homepage" || value.source === "direct" || value.source === "experience" || value.source === "mood" || value.source === "inspiration" || value.source === "destination" ? { source: value.source } : {}),
  };
}

function sanitiseDraft(value: unknown): JourneyPassportDraft | null {
  if (!value || typeof value !== "object") return null;
  const draft = value as Partial<JourneyPassportDraft>;
  if (draft.schemaVersion !== JOURNEY_PASSPORT_SCHEMA_VERSION || !draft.state || typeof draft.savedAt !== "number" || Date.now() - draft.savedAt > MAX_DRAFT_AGE) return null;
  const raw = draft.state as Partial<JourneyPassportState>;
  const rawMoment = raw.currentMoment === "destination" ? "pace-and-timing" : raw.currentMoment;
  const currentMoment = momentValues.has(rawMoment as JourneyMomentId) ? rawMoment as JourneyMomentId : "welcome";
  const entryContext = sanitiseEntryContext(raw.entryContext);
  const state: JourneyPassportState = {
    ...createInitialJourneyPassportState(entryContext), currentMoment,
    name: typeof raw.name === "string" ? sanitizeTravellerName(raw.name) : "",
    companion: companionValues.has(raw.companion ?? "") ? raw.companion! : "",
    dreamJourney: dreamValues.has(raw.dreamJourney ?? "") ? raw.dreamJourney! : "",
    travelStyles: Array.isArray(raw.travelStyles) ? [...new Set(raw.travelStyles.filter((item): item is string => typeof item === "string" && styleValues.has(item)))].slice(0, 3) : [],
    timing: timingValues.has(raw.timing ?? "") ? raw.timing! : "",
    startDate: typeof raw.startDate === "string" ? raw.startDate : "", endDate: typeof raw.endDate === "string" ? raw.endDate : "",
    preferredDestinations: Array.isArray(raw.preferredDestinations) ? raw.preferredDestinations.filter((item): item is SelectedDestination => isSelectedDestination(item)).slice(0, MAX_PREFERRED_DESTINATIONS) : [],
    getawayDescription: typeof raw.getawayDescription === "string" ? sanitizeGetawayDescription(raw.getawayDescription) : "",
    departureCity: typeof raw.departureCity === "string" ? raw.departureCity.slice(0, 80) : "",
    mobile: typeof raw.mobile === "string" ? raw.mobile.replace(/\D/g, "").slice(0, 10) : "",
    journeyReference: typeof raw.journeyReference === "string" ? raw.journeyReference.slice(0, 12) : "",
    visitedMoments: Array.isArray(raw.visitedMoments) ? [...new Set(raw.visitedMoments.map((id): string => (id === "destination" ? "pace-and-timing" : String(id))).filter((id): id is JourneyMomentId => momentValues.has(id as JourneyMomentId)))] : ["welcome"],
    completion: "idle", navigationDirection: "none", updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : draft.savedAt,
  };
  const currentIndex = journeyMomentIndex(state.currentMoment);
  const earliestInvalid = journeyMoments.slice(1, currentIndex).findIndex((moment) => !moment.validate(state));
  if (earliestInvalid >= 0) state.currentMoment = journeyMoments[earliestInvalid + 1].id;
  return { schemaVersion: JOURNEY_PASSPORT_SCHEMA_VERSION, state, savedAt: draft.savedAt };
}

function readStoredDraft(userId?: string | null): string | null {
  try {
    return (
      localStorage.getItem(getJourneyDraftStorageKey(userId)) ??
      sessionStorage.getItem(getJourneySessionStorageKey(userId))
    );
  } catch {
    return null;
  }
}

function writeStoredDraft(
  draft: JourneyPassportDraft & { completedSteps?: number; hasUserInput?: boolean },
  userId?: string | null
) {
  const serialized = JSON.stringify(draft);
  try {
    localStorage.setItem(getJourneyDraftStorageKey(userId), serialized);
  } catch { /* ignore */ }
  try {
    sessionStorage.setItem(getJourneySessionStorageKey(userId), serialized);
  } catch { /* ignore */ }
}

function removeStoredDraft(userId?: string | null) {
  try {
    localStorage.removeItem(getJourneyDraftStorageKey(userId));
    localStorage.removeItem(JOURNEY_PASSPORT_LOCAL_KEY);
  } catch { /* ignore */ }
  try {
    sessionStorage.removeItem(getJourneySessionStorageKey(userId));
    sessionStorage.removeItem(JOURNEY_PASSPORT_SESSION_KEY);
  } catch { /* ignore */ }
}

function syncHistoryToMoment(targetId: JourneyMomentId) {
  const target = journeyMomentIndex(targetId);
  window.history.replaceState({ ...(window.history.state ?? {}), journeyMoment: "welcome" }, "");
  journeyMoments.slice(1, target + 1).forEach((candidate) => {
    window.history.pushState({ ...(window.history.state ?? {}), journeyMoment: candidate.id }, "");
  });
}

export function useJourneyPassport(
  initialEntryContext: JourneyPassportEntryContext = {},
  options: { autoResume?: boolean; userId?: string | null } = {},
) {
  const entryContextRef = useRef(initialEntryContext);
  const autoResumeRef = useRef(Boolean(options.autoResume));
  const userId = options.userId ?? null;
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  const hasUserInputRef = useRef(false);
  const [state, dispatch] = useReducer(reducer, initialEntryContext, createInitialJourneyPassportState);
  const [hydrated, setHydrated] = useState(false);
  const [resumeDraft, setResumeDraft] = useState<JourneyPassportDraft | null>(null);
  const currentIndex = journeyMomentIndex(state.currentMoment);
  const moment = journeyMoments[currentIndex] ?? journeyMoments[0];
  const isValid = moment.validate(state);

  const trackedDispatch: typeof dispatch = (action) => {
    if (action.type === "update" || action.type === "toggle-style") {
      hasUserInputRef.current = true;
    } else if (action.type === "reset") {
      hasUserInputRef.current = false;
    }
    dispatch(action);
  };

  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = userId;
    if (prevUserId !== undefined && prevUserId && !userId) {
      hasUserInputRef.current = false;
      setResumeDraft(null);
      dispatch({ type: "reset", value: entryContextRef.current });
      return;
    }

    let entryContext = entryContextRef.current;
    let restoredMoment: JourneyMomentId = "welcome";
    try {
      const storedEntry = sessionStorage.getItem(JOURNEY_PASSPORT_ENTRY_KEY);
      if (storedEntry) { const parsedEntry: unknown = JSON.parse(storedEntry); entryContext = { ...entryContext, ...sanitiseEntryContext(parsedEntry) }; sessionStorage.removeItem(JOURNEY_PASSPORT_ENTRY_KEY); dispatch({ type: "reset", value: entryContext }); }
      const storedDraft = readStoredDraft(userId);
      if (storedDraft) {
        const parsedRaw = JSON.parse(storedDraft) as { completedSteps?: number; hasUserInput?: boolean };
        const safe = sanitiseDraft(parsedRaw);
        const hasProgress = (typeof parsedRaw?.completedSteps === "number" && parsedRaw.completedSteps >= 1) || Boolean(parsedRaw?.hasUserInput);
        if (safe && hasProgress) {
          hasUserInputRef.current = Boolean(parsedRaw?.hasUserInput);
          if (autoResumeRef.current && safe.state.currentMoment !== "welcome") {
            dispatch({ type: "restore", value: safe.state });
            setResumeDraft(null);
            restoredMoment = safe.state.currentMoment;
          } else {
            setResumeDraft(safe);
          }
        } else {
          removeStoredDraft(userId);
        }
      }
    } catch { removeStoredDraft(userId); }
    syncHistoryToMoment(restoredMoment);
    setHydrated(true);
  }, [userId]);

  const completedMoments = useMemo(() => journeyMoments.filter((candidate, index) => index < currentIndex && candidate.validate(state)).map((candidate) => candidate.id), [currentIndex, state]);

  useEffect(() => {
    if (!hydrated || state.completion !== "idle" || state.currentMoment === "welcome") return;
    if (!hasUserInputRef.current && completedMoments.length === 0) return;
    writeStoredDraft(
      {
        schemaVersion: JOURNEY_PASSPORT_SCHEMA_VERSION,
        state,
        savedAt: Date.now(),
        completedSteps: completedMoments.length,
        hasUserInput: hasUserInputRef.current,
      },
      userId
    );
  }, [hydrated, state, completedMoments.length, userId]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const id = event.state?.journeyMoment as JourneyMomentId | undefined;
      if (!id || !momentValues.has(id)) return;
      const target = journeyMomentIndex(id);
      const direction = target < journeyMomentIndex(state.currentMoment) ? "backward" : "forward";
      const canOpen = target <= 0 || journeyMoments.slice(1, target + 1).every((candidate) => candidate.validate(state));
      if (canOpen) {
        if (id === "welcome" && state.currentMoment !== "welcome" && (hasUserInputRef.current || completedMoments.length > 0)) {
          const draft: JourneyPassportDraft = { schemaVersion: JOURNEY_PASSPORT_SCHEMA_VERSION, state, savedAt: Date.now() };
          setResumeDraft(draft);
          writeStoredDraft({ ...draft, completedSteps: completedMoments.length, hasUserInput: hasUserInputRef.current }, userId);
        }
        dispatch({ type: "go-to", value: id, direction });
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [state, completedMoments.length, userId]);

  const navigate = (id: JourneyMomentId, direction: "forward" | "backward", history: "push" | "none" = "push") => { dispatch({ type: "go-to", value: id, direction }); if (history === "push") window.history.pushState({ ...(window.history.state ?? {}), journeyMoment: id }, ""); };
  const next = () => { if (!isValid || currentIndex >= journeyMoments.length - 1) return false; navigate(journeyMoments[currentIndex + 1].id, "forward"); return true; };
  const previous = () => {
    if (currentIndex <= 0) return false;
    const targetId = journeyMoments[currentIndex - 1].id;
    if (targetId === "welcome" && state.currentMoment !== "welcome" && (hasUserInputRef.current || completedMoments.length > 0)) {
      const draft: JourneyPassportDraft = { schemaVersion: JOURNEY_PASSPORT_SCHEMA_VERSION, state, savedAt: Date.now() };
      setResumeDraft(draft);
      writeStoredDraft({ ...draft, completedSteps: completedMoments.length, hasUserInput: hasUserInputRef.current }, userId);
    }
    navigate(targetId, "backward", "none");
    return true;
  };
  const goTo = (id: JourneyMomentId) => { const target = journeyMomentIndex(id); if (target < 0 || target > currentIndex) return; navigate(id, target < currentIndex ? "backward" : "forward"); };
  const skipTo = (id: JourneyMomentId) => {
    dispatch({ type: "go-to", value: id, direction: "forward" });
    syncHistoryToMoment(id);
  };
  const resume = () => {
    if (!resumeDraft) return;
    hasUserInputRef.current = true;
    dispatch({ type: "restore", value: resumeDraft.state });
    syncHistoryToMoment(resumeDraft.state.currentMoment);
    setResumeDraft(null);
  };
  const startAgain = () => { hasUserInputRef.current = false; removeStoredDraft(userId); setResumeDraft(null); dispatch({ type: "reset", value: initialEntryContext }); };
  const clearDraft = () => { hasUserInputRef.current = false; removeStoredDraft(userId); };

  return { state, moment, currentIndex, completedMoments, isValid, hydrated, resumeDraft, dispatch: trackedDispatch, next, previous, goTo, skipTo, resume, startAgain, clearDraft };
}
