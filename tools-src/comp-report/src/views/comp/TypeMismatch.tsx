// Co-op or condo, like for like (Dispatch 14): the engine keeps a comp of the
// other type out of every statistic. Co-op is the new-report default and most
// of Tribeca is condos, so a report set to the wrong type would sort fine and
// then have no range, for a reason Sort never showed. This says it where it
// matters, with the one-click fix. It names the comps (the walk of 2026-11-10:
// "1 comp isn't a condo" left the agent hunting for it), and offers to flip the
// report only when most of its comps are the other type; otherwise the fix is to
// take the odd one out.
import { compAddress } from '../workspace/comps.tsx';
import type { Workspace } from '../workspace/model.ts';
import '../../styles/compform.css';

export function TypeMismatch({ ws }: { ws: Workspace }) {
  const ids = new Set((ws.output?.warnings ?? []).filter((w) => w.code === 'property_type_mismatch').flatMap((w) => w.comp_ids ?? []));
  if (!ids.size) return null;
  const n = ids.size;
  const coop = ws.propertyType === 'coop';
  const other = coop ? 'condo' : 'coop';
  const odd = ws.comps.filter((c) => ids.has(c.id));
  const live = ws.comps.filter((c) => c.judgment && !c.judgment.removedAt && !c.unsortable).length;
  const names = odd.map(compAddress);
  const named = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  // Most comps the other type: the report's type is likely what's wrong. Otherwise the odd comps are.
  const flip = n * 2 > live;
  return (
    <div className="type-mismatch" role="status">
      <p>
        <strong>{n} comp{n === 1 ? ' isn’t a' : 's aren’t'} {coop ? 'co-op' : 'condo'}{n === 1 ? '' : 's'}</strong>{named ? ` (${named})` : ''}, and this report is a {coop ? 'co-op' : 'condo'}.
        Comps count like for like only, so {n === 1 ? 'it counts' : 'they count'} in nothing.
      </p>
      {!ws.readOnly && (flip ? (
        <button type="button" className="btn" onClick={() => ws.setPropertyType(other)}>
          Make this report a {other === 'coop' ? 'co-op' : 'condo'}
        </button>
      ) : (
        <button
          type="button"
          className="btn"
          onClick={() => {
            // Like one comp's ×, it says what it did and offers Undo (2026-12-04 walk, #12), and a failure is said.
            const rcs = odd.flatMap((c) => (c.judgment ? [c.judgment.reportCompId] : []));
            const put = (removed: boolean) => Promise.allSettled(rcs.map((rc) => ws.editComp(rc, { removed })))
              .then((r) => r.filter((x) => x.status === 'rejected').length);
            void put(true).then((failed) => {
              if (failed) return ws.toast(`${failed} of ${rcs.length} not taken out. Try again.`);
              ws.toast(`${rcs.length === 1 ? named : `${rcs.length} comps`} out of the report.`, {
                label: 'Undo',
                run: () => void put(false).then((f) => { if (f) ws.toast(`${f} not put back: use Removed, at the bottom of Sort.`); }),
              });
            });
          }}
        >
          Take {n === 1 ? 'it' : 'them'} out
        </button>
      ))}
    </div>
  );
}
