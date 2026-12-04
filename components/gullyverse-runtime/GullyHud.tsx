"use client";

import { useEffect, useState, type RefObject } from "react";
import { mapStops, type CypherStart } from "./cypher-map";

export type InputMode = "keys" | "touch";

/** Keys or touch, from the last input used; starts from the primary pointer. */
export function useInputMode(): InputMode {
  const [mode, setMode] = useState<InputMode>(() =>
    typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? "touch" : "keys");
  useEffect(() => {
    const keys = () => setMode("keys");
    const pointer = (event: PointerEvent) => setMode(event.pointerType === "touch" ? "touch" : "keys");
    window.addEventListener("keydown", keys);
    window.addEventListener("pointerdown", pointer);
    return () => { window.removeEventListener("keydown", keys); window.removeEventListener("pointerdown", pointer); };
  }, []);
  return mode;
}

export type Zone = "Market lane" | "Navigation approach" | "Cypher gate" | "Cypher forecourt" | "Cypher plaza";
export const zoneAt = (z: number): Zone => {
  if (z < -22) return "Cypher plaza";
  if (z < -15.65) return "Cypher forecourt";
  if (z < -11.4) return "Cypher gate";
  if (z < -1.5) return "Navigation approach";
  return "Market lane";
};
export function HudLocation({ zone }: { zone: Zone }) {
  return <p className="gully-location" aria-live="polite">{zone}</p>;
}

const interactionLabels = {
  events: "View events",
  team: "View team murals",
  aftermovie: "Watch Aftermovie",
  accommodation: "View accommodation",
  contact: "Leave a message",
};

export type HudInteraction = keyof typeof interactionLabels;

/** The scene positions this element each frame using the same camera as the world. */
export function HudPrompt({ element, interaction, input, activate }: {
  element: RefObject<HTMLDivElement | null>;
  interaction: HudInteraction;
  input: InputMode;
  activate(): void;
}) {
  const action = interactionLabels[interaction];
  return <div ref={element} className="hud-anchor" data-interaction={interaction} hidden>
    <span className="hud-anchor-mark" aria-hidden="true" />
    <span className="hud-anchor-leader" aria-hidden="true" />
    <button type="button" className="hud-prompt" aria-keyshortcuts="E" aria-label={action} onClick={activate}>
      {input === "keys" ? <kbd aria-hidden="true">E</kbd> : <span className="hud-tap" aria-hidden="true">Tap</span>}
      <strong className="hud-prompt-label">{action}</strong>
    </button>
  </div>;
}

export type ArrivalProgress = { done: number; total: number };

/** Full-screen loading: a plain progress bar from real chunk progress. */
export function HudLoading({ start, progress, message, children }: {
  start: CypherStart | "quarry";
  progress: ArrivalProgress;
  /** Replaces the bar (restoring 3D, errors). */
  message?: string | null;
  children?: React.ReactNode;
}) {
  const destination = start === "quarry" ? "Quarry" : mapStops.find(stop => stop.id === start)?.label ?? "Market lane";
  // Each arrival chunk is one step; preparing the scene for the first frame is the last.
  const percent = progress.total ? Math.round(progress.done / (progress.total + 1) * 100) : 0;
  return <div className="native-loading hud-loading" role="status" data-failed={message ? true : undefined}>
    {message ? <p className="hud-loading-message">{message}</p> : <div className="hud-loading-bar">
      <p><span>Loading {destination}</span><span>{percent}%</span></p>
      <div className="hud-meter" role="progressbar" aria-label={`Loading ${destination}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
    </div>}
    {children}
  </div>;
}

/** Small line icons for the touch legend. */
export const PadIcon = () => <svg className="hud-glyph" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
</svg>;
export const DragIcon = () => <svg className="hud-glyph" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
</svg>;
