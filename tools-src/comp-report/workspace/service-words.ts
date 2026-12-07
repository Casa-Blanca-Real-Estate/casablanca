// The engine's service level (factor 14: the door and the concierge) in words an agent and a client read,
// never "service" alone (Noble's second walk, NS-7: "less service" read as nothing). The writer's lines and
// Sort's chips both take their words from here.

const DOOR_WORDS: Record<string, string> = {
  'full-time doorman': 'a full-time doorman',
  'part-time doorman': 'a part-time doorman',
  'virtual doorman': 'a virtual doorman',
  'doorman (hours not stated)': 'a doorman',
  'no doorman listed': 'no doorman',
};

/** The engine's service basis ("subject: full-time doorman; comp: no doorman listed") as each side's words. */
export function serviceSides(basis: string | null | undefined): { home: string; comp: string } | null {
  const m = /^[^:;]+: ([^;]+); [^:;]+: ([^;]+)$/.exec((basis ?? '').trim());
  if (!m) return null;
  const words = (part: string) => {
    const [door, ...rest] = part.split(', ').map((x) => x.trim());
    const d = DOOR_WORDS[door!];
    if (!d) return null;
    return rest.includes('concierge') ? `${d} and a concierge` : d;
  };
  const home = words(m[1]!), comp = words(m[2]!);
  return home && comp ? { home, comp } : null;
}
