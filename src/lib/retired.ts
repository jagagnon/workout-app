/**
 * Lifts no longer trained, by canonical name. Their history stays, but they sit under
 * Other on Records, are not offered on /log, and get_prs marks them so the generator
 * does not prescribe them.
 */
const RETIRED = new Set(["Poliquin step-down"]);

export const isRetired = (canonicalName: string): boolean => RETIRED.has(canonicalName);
