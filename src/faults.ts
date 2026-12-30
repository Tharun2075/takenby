/** The failure switch, for tests and demos: FAIL=exa:500 or FAIL=exa:500,gleif:slow */

const MODES = ["500", "slow", "429", "empty", "closed"] as const;
export type FaultMode = (typeof MODES)[number];
export type Faults = ReadonlyMap<string, FaultMode>;

export function parseFaults(value: string | undefined, environment: string | undefined): Faults {
  const faults = new Map<string, FaultMode>();
  if (!value || environment === "production") return faults;
  for (const part of value.split(",")) {
    const [service = "", mode = ""] = part.trim().split(":");
    const known = MODES.find((m) => m === mode);
    if (!service || !known) throw new Error(`FAIL must look like <service>:<${MODES.join("|")}>`);
    faults.set(service, known);
  }
  return faults;
}
