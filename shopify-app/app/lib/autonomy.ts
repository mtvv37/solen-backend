// Autonomy levels, from Solen's ladder: recommend -> prepare -> test on its own -> ship on its own.
export type Autonomy = "validation" | "auto_test" | "autopilot";
export const AUTONOMY_LEVELS: readonly Autonomy[] = ["validation", "auto_test", "autopilot"];
