import React from "react";

const LEVELS = [0.35, 0.7, 1, 0.55, 0.8, 0.4];
const LARGE_LEVELS = [0.25, 0.45, 0.7, 0.4, 0.85, 1, 0.6, 0.9, 0.5, 0.75, 0.4, 0.25];

/** Sound wave used as the brand mark, and as the live state of a call. */
export const VoiceWave: React.FC<{ large?: boolean; state?: string }> = ({ large, state = "" }) => (
  <span className={`voice-wave ${large ? "large" : ""} ${state}`} aria-hidden="true">
    {(large ? LARGE_LEVELS : LEVELS).map((level, i) => (
      <span key={i} style={{ "--level": level, "--delay": `-${(i * 0.37) % 1.8}s` } as React.CSSProperties} />
    ))}
  </span>
);
