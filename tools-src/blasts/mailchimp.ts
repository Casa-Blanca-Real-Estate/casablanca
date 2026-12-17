// A thin Mailchimp Marketing API client: only the calls the Blast Builder makes (brief §9).
// The key never leaves the server. MAILCHIMP_API_KEY is the whole key, "<hash>-us12"; the data
// centre comes from MAILCHIMP_SERVER_PREFIX, or from the key's own suffix when that isn't set.
//
// Nothing here may send to the whole list: every campaign's recipients carry a saved segment id
// (recipientsFor refuses anything else), and createCampaign/updateCampaign check it again.

export class MailchimpError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly errors: { field?: string; message?: string }[];
  constructor(status: number, title: string, detail: string, errors: { field?: string; message?: string }[] = []) {
    super(`${title}: ${detail}`);
    this.status = status;
    this.detail = detail;
    this.errors = errors;
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface MailchimpConfig { apiKey: string; server: string }

/** The key and server from the environment, or null when the key isn't set. */
export function mailchimpConfig(env: Record<string, string | undefined>): MailchimpConfig | null {
  const apiKey = (env.MAILCHIMP_API_KEY ?? '').trim();
  if (!apiKey) return null;
  const server = (env.MAILCHIMP_SERVER_PREFIX ?? '').trim().toLowerCase() || (apiKey.match(/-([a-z]+\d+)$/i)?.[1] ?? '').toLowerCase();
  if (!/^[a-z]+\d+$/.test(server)) return null;
  return { apiKey, server };
}

export interface Recipients { list_id: string; segment_opts: { saved_segment_id: number } }

export interface CampaignSettings {
  subject_line: string;
  preview_text: string;
  title: string;
  from_name: string;
  reply_to: string;
  to_name?: string;
  folder_id?: string;
}

export interface Campaign {
  id: string;
  web_id: number;
  status: string;
  send_time?: string;
  recipients?: { recipient_count?: number };
  settings?: Partial<CampaignSettings>;
}

/** Refuses recipients without a segment: the brief's "never all subscribed contacts" (§7). */
export function assertSegmented(r: Recipients): void {
  const id = r?.segment_opts?.saved_segment_id;
  if (!r?.list_id || !Number.isInteger(id) || id <= 0) throw new Error('refused: a blast must go to a segment, never the whole audience');
}

export interface Mailchimp {
  createCampaign(recipients: Recipients, settings: CampaignSettings): Promise<Campaign>;
  updateCampaign(id: string, recipients: Recipients, settings: CampaignSettings): Promise<Campaign>;
  getCampaign(id: string): Promise<Campaign>;
  setContent(id: string, html: string): Promise<void>;
  getContent(id: string): Promise<string>;
  test(id: string, emails: string[]): Promise<void>;
  schedule(id: string, at: Date): Promise<void>;
  unschedule(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  checklist(id: string): Promise<{ ready: boolean; items: { type: string; heading: string; details: string }[] }>;
  segmentCount(listId: string, segmentId: number): Promise<number>;
  segmentMembers(listId: string, segmentId: number): Promise<string[]>;
  /** A static segment with exactly these emails: made, or its members replaced. Returns its id and size. */
  staticSegment(listId: string, name: string, emails: string[], existing?: number | null): Promise<{ id: number; count: number }>;
  segments(listId: string): Promise<{ id: number; name: string; type: string; member_count: number }[]>;
  verifiedDomains(): Promise<{ domain: string; verified: boolean; authenticated: boolean }[]>;
  uploadFile(name: string, base64: string, folderId?: number | null): Promise<string>;
  findCampaigns(query: string): Promise<{ id: string; title: string; subject: string; status: string; send_time: string }[]>;
}

export function mailchimpClient(cfg: MailchimpConfig, fetchFn: Fetch = fetch): Mailchimp {
  const base = `https://${cfg.server}.api.mailchimp.com/3.0`;
  const auth = 'Basic ' + Buffer.from('studio:' + cfg.apiKey).toString('base64');

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetchFn(base + path, {
      method,
      headers: { Authorization: auth, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 204) return undefined as T;
    const raw = await res.text();
    let j: unknown = null;
    try { j = raw ? JSON.parse(raw) : null; } catch { j = null; }
    if (!res.ok) {
      const o = (j && typeof j === 'object' ? j : {}) as { title?: string; detail?: string; errors?: { field?: string; message?: string }[] };
      throw new MailchimpError(res.status, o.title ?? `HTTP ${res.status}`, o.detail ?? raw.slice(0, 300), Array.isArray(o.errors) ? o.errors : []);
    }
    return j as T;
  }

  return {
    async createCampaign(recipients, settings) {
      assertSegmented(recipients);
      return call<Campaign>('POST', '/campaigns', { type: 'regular', recipients, settings: { to_name: '*|FNAME|*', ...settings } });
    },
    async updateCampaign(id, recipients, settings) {
      assertSegmented(recipients);
      return call<Campaign>('PATCH', `/campaigns/${enc(id)}`, { recipients, settings: { to_name: '*|FNAME|*', ...settings } });
    },
    getCampaign: (id) => call<Campaign>('GET', `/campaigns/${enc(id)}?fields=id,web_id,status,send_time,recipients.recipient_count,settings`),
    async setContent(id, html) { await call('PUT', `/campaigns/${enc(id)}/content`, { html }); },
    async getContent(id) { return (await call<{ html?: string }>('GET', `/campaigns/${enc(id)}/content?fields=html`)).html ?? ''; },
    async test(id, emails) { await call('POST', `/campaigns/${enc(id)}/actions/test`, { test_emails: emails, send_type: 'html' }); },
    async schedule(id, at) { await call('POST', `/campaigns/${enc(id)}/actions/schedule`, { schedule_time: at.toISOString().replace(/\.\d{3}Z$/, '+00:00') }); },
    async unschedule(id) { await call('POST', `/campaigns/${enc(id)}/actions/unschedule`); },
    async remove(id) { await call('DELETE', `/campaigns/${enc(id)}`); },
    async checklist(id) {
      const j = await call<{ is_ready: boolean; items?: { type: string; heading: string; details: string }[] }>('GET', `/campaigns/${enc(id)}/send-checklist`);
      return { ready: Boolean(j.is_ready), items: (j.items ?? []).filter((i) => i.type !== 'success') };
    },
    async segmentCount(listId, segmentId) {
      return (await call<{ member_count?: number }>('GET', `/lists/${enc(listId)}/segments/${segmentId}?fields=member_count`)).member_count ?? 0;
    },
    async segmentMembers(listId, segmentId) {
      const out: string[] = [];
      for (let offset = 0; offset < 20000; offset += 1000) {
        const j = await call<{ members?: { email_address: string; status: string }[]; total_items?: number }>('GET',
          `/lists/${enc(listId)}/segments/${segmentId}/members?count=1000&offset=${offset}&fields=members.email_address,members.status,total_items`);
        const page = j.members ?? [];
        for (const m of page) if (m.status === 'subscribed') out.push(m.email_address.toLowerCase());
        if (page.length < 1000) break;
      }
      return out;
    },
    async staticSegment(listId, name, emails, existing) {
      if (existing) {
        // Replace the members: the ones that shouldn't be there out, the new ones in.
        const now = await this.segmentMembers(listId, existing).catch(() => null);
        if (now) {
          const want = new Set(emails);
          const have = new Set(now);
          const add = emails.filter((e) => !have.has(e));
          const removeList = now.filter((e) => !want.has(e));
          if (add.length || removeList.length) {
            await call('POST', `/lists/${enc(listId)}/segments/${existing}`, { members_to_add: add, members_to_remove: removeList });
          }
          return { id: existing, count: await this.segmentCount(listId, existing) };
        }
      }
      const j = await call<{ id: number; member_count?: number }>('POST', `/lists/${enc(listId)}/segments`, { name, static_segment: emails });
      return { id: j.id, count: j.member_count ?? (await this.segmentCount(listId, j.id)) };
    },
    async segments(listId) {
      const j = await call<{ segments?: { id: number; name: string; type: string; member_count: number }[] }>('GET',
        `/lists/${enc(listId)}/segments?count=1000&fields=segments.id,segments.name,segments.type,segments.member_count`);
      return j.segments ?? [];
    },
    async verifiedDomains() {
      const j = await call<{ domains?: { domain: string; verified: boolean; authenticated: boolean }[] }>('GET', '/verified-domains');
      return j.domains ?? [];
    },
    async uploadFile(name, base64, folderId) {
      const j = await call<{ full_size_url: string }>('POST', '/file-manager/files', { name, file_data: base64, ...(folderId ? { folder_id: folderId } : {}) });
      return j.full_size_url;
    },
    async findCampaigns(query) {
      const j = await call<{ results?: { campaign?: { id: string; status: string; send_time: string; settings?: { title?: string; subject_line?: string } } }[] }>('GET',
        `/search-campaigns?query=${encodeURIComponent(query)}`);
      return (j.results ?? []).map((r) => r.campaign).filter((c): c is NonNullable<typeof c> => Boolean(c)).map((c) => ({
        id: c.id, status: c.status, send_time: c.send_time, title: c.settings?.title ?? '', subject: c.settings?.subject_line ?? '',
      }));
    },
  };
}

const enc = encodeURIComponent;
