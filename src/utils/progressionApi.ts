import { adoptServerProgression, getProgression, saveProgression } from '../game/loadoutData';
import { CombatSkillId, ProgressionState, QuestKind } from '../types/game';

/**
 * Best-effort server sync. Call setProgressionAuthToken(token) after sign-in
 * (and setProgressionAuthToken(null) on sign-out). Guests simply never hit the server.
 */
let authToken: string | null = null;
export function setProgressionAuthToken(token: string | null) {
  authToken = token;
}

async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any | null> {
  if (!authToken) return null;
  try {
    const res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await res.json();
  } catch {
    return null;
  }
}

/** Call after sign-in: server state becomes canonical (local-only cosmetics are kept). */
export async function pullProgressionFromServer(): Promise<ProgressionState | null> {
  const json = await call('GET', '/api/progression/me');
  return json?.success ? adoptServerProgression(json.progression) : null;
}

export async function pushClaim(kind: QuestKind, id: string | number) {
  const json = await call('POST', '/api/progression/claim', { kind, id });
  if (json?.success && json.progression) adoptServerProgression(json.progression);
  return json;
}

export async function pushCosmetics(payload: { unlock?: string; equip?: string }) {
  const json = await call('POST', '/api/progression/cosmetics', payload);
  if (json?.success && json.progression) adoptServerProgression(json.progression);
  return json;
}

export async function pushSkills(payload: { unlock?: CombatSkillId; equip?: CombatSkillId[] }) {
  const json = await call('POST', '/api/progression/skills', payload);
  if (json?.success && json.progression) adoptServerProgression(json.progression);
  return json;
}

/** Call with the `progression` object returned by /api/leaderboard/submit. */
export function applySubmitResponse(json: { progression?: unknown } | null | undefined) {
  if (json?.progression) adoptServerProgression(json.progression);
}

export { getProgression, saveProgression };
