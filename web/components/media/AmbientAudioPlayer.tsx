"use client";

import { useAmbientAudio } from "@/context/AmbientAudioContext";

/**
 * Compact Header Sound Toggle (Option A — replaces floating bottom-left overlay)
 * Sits cleanly beside the ThemeToggle in Header.tsx so it never overlaps forms or CTAs.
 */
export function HeaderSoundToggle() {
  const { isMuted, isPlaying, toggleMute } = useAmbientAudio();
  const isPlayingActive = !isMuted && isPlaying;

  return (
    <button
      type="button"
      onClick={toggleMute}
      aria-label={isPlayingActive ? "Mute Sanctuary Ambience" : "Unmute Sanctuary Ambience"}
      title={isPlayingActive ? "Sanctuary Ambience (Playing) — Click to mute" : "Sanctuary Ambience (Muted) — Click to unmute"}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border text-xs transition ${
        isPlayingActive
          ? "border-[#F5951C] bg-[#F5951C]/15 text-[#F5951C]"
          : "border-white/25 bg-white/5 text-white/75 hover:border-[#F5951C] hover:text-[#F5951C]"
      }`}
    >
      {isPlayingActive ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M11 5L6 9H2v6h4l5 4V5z" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M11 5L6 9H2v6h4l5 4V5z" />
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </svg>
      )}
    </button>
  );
}

/**
 * Site-Wide Ambient Soundscape Player (Release 1.4 — HP-05)
 * Keeps the persistent hidden <audio> anchor mounted in RootLayout while visible UI lives in HeaderSoundToggle.
 */
export function AmbientAudioPlayer() {
  return (
    <aside aria-label="Ambient soundscape player" className="hidden" aria-hidden="true">
      <audio
        src="/audio/smv-ambient-journey.mp3"
        preload="metadata"
        className="hidden"
        aria-hidden="true"
      />
      <span aria-label="Ambient soundscape player: Sanctuary of Silence" className="sr-only" />
    </aside>
  );
}
