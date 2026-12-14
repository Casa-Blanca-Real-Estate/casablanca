// The team-only gate for the older Studio functions' edits: Brand Assets'
// upload and delete (netlify/functions/brand.mts) and the dashboard's workshop
// and changelog (site.mts). Reading stays open to everyone, signed in or not;
// only a change asks who's there. Kimani (2026-12-10): the creative tools
// don't lock out signed-out agents anymore (PR #120 closed), but brand files
// and the dashboard are only changed by the team.
//
// The team is SessionUser.team, as /api/studio/keys reads it: a comp report
// admin, the built-in list in server/access.ts, a team grant from the Access
// panel, or a preview's guest. Never the test user. The page sends the
// Identity token as X-Studio-Token (never Authorization: see
// docs/context or the 2026-10-30 lockout notes).
import { isStudioTeam } from '../access.ts';
import { HttpError } from '../http.ts';
import { requireUser, type AuthDeps } from '../session.ts';

/**
 * Null when the request comes from the Studio's team; otherwise the refusal
 * to send back, as JSON {error, message}: 401 signed_out, 403 not_team, …,
 * carrying `headers` (the function's own CORS) so the page can read it.
 */
export async function teamEditRefusal(req: Request, deps: AuthDeps, headers: Record<string, string> = {}): Promise<Response | null> {
  try {
    const user = await requireUser(req, deps);
    if (user.test || !isStudioTeam(user, user.team)) {
      throw new HttpError(403, 'not_team', 'Only the Studio team can change this.');
    }
    return null;
  } catch (error) {
    const refusal = error instanceof HttpError ? error : null;
    if (!refusal) console.error('team edit gate: unhandled error', error);
    return new Response(
      JSON.stringify({ error: refusal?.code ?? 'internal', message: refusal?.message ?? 'Something went wrong on our side.' }),
      {
        status: refusal?.status ?? 500,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      },
    );
  }
}
