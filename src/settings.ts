/**
 * The limits when no setting says otherwise. render.yaml, .env.example and docs/DETAILS.md name the same numbers, and
 * tests/settings.test.ts fails when one of them differs.
 */
export const LIMITS = {
  /** Paid calls in a UTC day and in the whole event, and the part of both that is kept for plain names. */
  daily: 110, event: 440, plain: 30,
  /** For one visitor: paid calls in a UTC day, the part of them kept for plain names, and new names. */
  visitor: 45, visitorPlain: 10, visitorChecks: 100,
};
