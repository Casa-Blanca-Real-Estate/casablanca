"""Slice 1, first pass: demand per neighborhood from InCasa's NBHD Summary history."""
import sys, re, pandas as pd, numpy as np
src, outdir = sys.argv[1], sys.argv[2]
df = pd.read_pickle(src) if src.endswith('.pkl') else pd.read_excel(src)
T = 'a_GroupTimeStamp'
df = df[df.Neighborhood.notna()].copy()

ALIAS = {'bed-stuy': 'Bedford-Stuyvesant', 'greenpoint': 'Greenpoint', 'tribeca': 'Tribeca',
         'kips bay': 'Kips Bay', 'dumbo': 'Dumbo'}
def key(r):
    p = r['Neighborhood|ParentOrSelf']
    if isinstance(p, str) and p.strip():
        return p.strip()
    n = re.sub(r'[.].*$', '', r.Neighborhood).strip().lower()
    return ALIAS.get(n, r.Neighborhood.strip().title())
df['nbhd'] = df.apply(key, axis=1)
df['mapped'] = df['Neighborhood|ParentOrSelf'].notna()
df['qty'] = df.Qty_Agents.fillna(0)

# Unmapped spellings: agents counted but no referrals asked for
un = df[~df.mapped]
unmapped = (un.groupby('Neighborhood').agg(first=(T, 'min'), last=(T, 'max'),
            snapshots=(T, 'nunique'), mean_agents=('qty', 'mean'), max_agents=('qty', 'max'))
            .sort_values('snapshots', ascending=False))
unmapped.to_csv(f'{outdir}/unmapped-spellings.csv')

wide = df.pivot_table(index=T, columns='nbhd', values='qty', aggfunc='sum').fillna(0).sort_index()
snaps = wide.index.to_series()
gap_h = snaps.diff().dt.total_seconds() / 3600

end = wide.index.max(); start = end - pd.Timedelta(days=365)
w = wide[wide.index > start]
ch = w.diff().iloc[1:]
months = (w.index.max() - w.index.min()).days / 30.44
# changes that waited overnight or over a weekend (gap > 12h)
long_gap = (gap_h[w.index[1:]] > 12).values

tab = pd.DataFrame({
    'agents_now': w.iloc[-1],
    'avg_agents_12m': w.mean(),
    'min_12m': w.min(), 'max_12m': w.max(),
    'pct_time_zero': (w == 0).mean() * 100,
    'changes_per_month': (ch != 0).sum() / months,
    'agents_added_12m': ch.clip(lower=0).sum(),
    'agents_dropped_12m': -ch.clip(upper=0).sum(),
    'pct_changes_waiting_overnight': ((ch != 0) & long_gap[:, None]).sum() / (ch != 0).sum().replace(0, np.nan) * 100,
}).round(2).sort_values('avg_agents_12m', ascending=False)
tab.to_csv(f'{outdir}/demand-by-neighborhood-12m.csv')

tot = wide.sum(axis=1)
summary = {
    'rows': len(df), 'snapshots': len(wide), 'first': str(wide.index.min()), 'last': str(end),
    'neighborhoods': wide.shape[1],
    'snapshots_12m': len(w),
    'gap_hours_median': round(gap_h.median(), 1),
    'gap_same_day_median_h': round(gap_h[gap_h < 12].median(), 1),
    'gap_overnight_median_h': round(gap_h[(gap_h >= 12) & (gap_h < 30)].median(), 1),
    'gap_weekend_median_h': round(gap_h[gap_h >= 30].median(), 1),
    'agent_slots_now': int(tot.iloc[-1]), 'agent_slots_avg_12m': round(tot[w.index].mean(), 1),
    'nbhds_with_agents_now': int((w.iloc[-1] > 0).sum()),
    'nbhd_changes_per_snapshot_12m': round((ch != 0).sum(axis=1).mean(), 1),
    'pct_changes_waiting_overnight_12m': round(((ch != 0).values & long_gap[:, None]).sum() / (ch != 0).values.sum() * 100, 1),
}
pd.Series(summary).to_csv(f'{outdir}/summary.csv', header=['value'])
monthly = tot.resample('MS').mean().round(1); monthly.to_csv(f'{outdir}/agent-slots-by-month.csv', header=['avg_agent_slots'])
print(pd.Series(summary).to_string()); print(); print(tab.head(45).to_string()); print(); print(unmapped.to_string())
print(); print(monthly.tail(14).to_string())
