// Usage tracking with PostHog (Kimani, 2026-12-08): during the holiday beta he can't sit beside every
// agent, so the comp report records what agents click, hover and use, as heatmaps and session replays,
// for him to follow along afterwards.
//
// Off unless the build has a key: VITE_POSTHOG_KEY (the project's public token, phc_…) and
// VITE_POSTHOG_HOST (https://us.i.posthog.com or https://eu.i.posthog.com), set in Netlify's
// environment and picked up by the next deploy. The library is loaded only then, as its own chunk of the
// bundle (its replay and heatmap add-ons come from PostHog's host when they start), and never in local
// development, for a preview's guest, or in demo mode.
//
// What a replay never holds: anything typed. Every input is masked (client names, budgets, notes), and
// so is any element marked data-ph-mask. Agents are told who they are by their Casa email and name, so a
// replay can be found per agent; nothing about a client is sent.
import type { Me } from './api.ts';
import { demoMode } from './dev-settings.ts';

const KEY = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim() || '';
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined)?.trim() || 'https://us.i.posthog.com';

let started: string | null = null;

/** Starts (once per person) once /me has said who's signed in. */
export function startUsage(me: Me): void {
  if (!KEY || import.meta.env.DEV || me.user.guest || demoMode()) return;
  if (started === me.user.email) return;
  started = me.user.email;
  void import('posthog-js').then(({ default: posthog }) => {
    posthog.init(KEY, {
      api_host: HOST,
      person_profiles: 'identified_only',
      autocapture: true,
      capture_pageview: 'history_change',
      enable_heatmaps: true,
      disable_surveys: true,
      session_recording: { maskAllInputs: true, maskTextSelector: '[data-ph-mask]' },
    });
    posthog.identify(me.user.email, { email: me.user.email, name: me.user.name ?? undefined, role: me.user.role, level: me.user.capability });
  }).catch(() => { /* tracking never gets in the way */ });
}

/** Sign out: the next person on this browser isn't recorded as the last one. */
export function stopUsage(): void {
  if (!started) return;
  started = null;
  void import('posthog-js').then(({ default: posthog }) => posthog.reset()).catch(() => {});
}
