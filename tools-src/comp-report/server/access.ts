// Who may use the comp report (design §13). One rule, enforced twice: by the
// Identity event functions at sign-up and log-in, and by every API request,
// whatever Identity decided.
//
//   1. an email in CR_ADMIN_EMAILS            → admin (the root list)
//   2. an unrevoked allowlist entry           → admin if an admin ticked Admin on it
//                                               (allowlist.admin, from 2026-11-06), else
//                                               that entry's role: agent, mentor or external
//   3. an email on one of Casa's domains      → agent
//   4. anything else                          → refused
//
// The test user's domain, @test.invalid (Dispatch 23 item 4), is refused
// before all four: it signs in with CR_TEST_KEY alone, never through Identity.
//
// An allowlist row that says admin (none can be written since CR-1.1; the
// database refuses them) grants nothing: the rule reads on as if it weren't
// there.
//
// Domains match exactly: listing casa-blanca.com does not admit
// email.casa-blanca.com. casa-blanca.com is always one of them: any Casa Google
// account signs in to the Studio, whatever the roster or the allowlist holds
// (Kimani, 2026-10-30). CR_ALLOWED_DOMAINS, comma-separated, adds more; an entry
// written "@casa-blanca.com" counts the same as "casa-blanca.com".
import type { Role } from './db.ts';

export const DEFAULT_DOMAINS = ['casa-blanca.com'];

/**
 * The Studio's team, built in: the old dev sign-in's list (keep in step with TEAM in
 * assets/studio-auth.js). Anyone else joins the team by a grant in the Access panel
 * (comp_report.allowlist.studio_team), which needs no PR.
 */
export const STUDIO_TEAM: readonly string[] = [
  'creative@email.casa-blanca.com', 'creative@casa-blanca.com', 'derek@casa-blanca.com', 'd.prestly@casa-blanca.com', 'emma@casa-blanca.com', 'erez@casa-blanca.com',
];

/** On the Studio's team: an admin, a preview's guest, the built-in list, or a team grant. */
export function isStudioTeam(user: { email: string; role: string; guest?: boolean }, granted = false): boolean {
  return user.role === 'admin' || Boolean(user.guest) || granted || STUDIO_TEAM.includes(user.email.trim().toLowerCase());
}

/** The roles an allowlist grant can give. Admin comes from CR_ADMIN_EMAILS only. */
export const GRANTABLE_ROLES: readonly Role[] = ['external', 'mentor', 'agent'];

export interface AccessConfig {
  domains: string[];
  adminEmails: string[];
}

export interface AccessDecision {
  allowed: boolean;
  role: Role | null;
  via: 'admin' | 'allowlist' | 'domain' | null;
}

function list(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function accessConfig(env: Record<string, string | undefined> = process.env): AccessConfig {
  const extra = list(env.CR_ALLOWED_DOMAINS).map((d) => d.replace(/^@/, ''));
  return {
    domains: [...new Set([...DEFAULT_DOMAINS, ...extra])],
    adminEmails: list(env.CR_ADMIN_EMAILS).filter((e) => normalizeEmail(e) === e),
  };
}

/** Lower-cased and trimmed, or null if it isn't a plausible single address. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1);
}

export function isCasaEmail(email: string, config: AccessConfig): boolean {
  return config.domains.includes(emailDomain(email));
}

/** The test user's domain: never a real sign-in, whatever the lists say. */
export const TEST_DOMAIN = 'test.invalid';
export const isTestAddress = (email: string) => emailDomain(email) === TEST_DOMAIN;

export function decide(email: string, config: AccessConfig, allowlistRole: Role | null, allowlistAdmin = false): AccessDecision {
  if (isTestAddress(email)) return { allowed: false, role: null, via: null };
  if (config.adminEmails.includes(email)) return { allowed: true, role: 'admin', via: 'admin' };
  // An admin grant rides on a valid grant: an old row that says role admin still grants nothing.
  if (allowlistAdmin && allowlistRole && GRANTABLE_ROLES.includes(allowlistRole)) return { allowed: true, role: 'admin', via: 'allowlist' };
  if (allowlistRole && GRANTABLE_ROLES.includes(allowlistRole)) return { allowed: true, role: allowlistRole, via: 'allowlist' };
  if (isCasaEmail(email, config)) return { allowed: true, role: 'agent', via: 'domain' };
  return { allowed: false, role: null, via: null };
}
