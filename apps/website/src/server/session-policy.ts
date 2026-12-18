/** Cookie de session (`httpOnly`), lu par le site et par `proxy.ts`. */
export const SESSION_COOKIE = 'heritage_session';

export const DAY_MS = 86_400_000;

export interface SessionPolicy {
  /** Durée d'une session, renouvelée à l'usage. */
  durationMs: number;
}

/** `HERITAGE_SESSION_DAYS` (1 à 90, 30 par défaut), comme le site actuel. */
export function readSessionPolicy(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): SessionPolicy {
  const days = Number.parseInt(environment.HERITAGE_SESSION_DAYS ?? '', 10);
  return { durationMs: (Number.isFinite(days) ? Math.min(90, Math.max(1, days)) : 30) * DAY_MS };
}
