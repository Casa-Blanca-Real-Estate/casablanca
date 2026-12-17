import sys, pandas as pd
R = {  # Derek's NBHD ratios.xlsx (2026-12-14), collapsed to neighborhood; unlisted NYC neighborhoods are 1
 'Dumbo':5,'Cobble Hill':5,'Greenpoint':5,'Williamsburg':4,'Carroll Gardens':4,'Columbia St Waterfront District':4,
 'Gowanus':3,'Park Slope':3,'Windsor Terrace':3,'Boerum Hill':3,'Prospect Heights':3,'Kensington':3,'Prospect Park South':3,'Red Hook':3,
 'Brooklyn Heights':2,'Downtown Brooklyn':2,'Fort Greene':2,'Clinton Hill':2,'Bedford-Stuyvesant':2,'Bushwick':2,'Crown Heights':2,
 'Prospect Lefferts Gardens':2,'Greenwood':2,
 'Tribeca':7,'Soho':7,'Central Park South':5,'Midtown South':5,'Flatiron':4,'Chinatown':4,'Nolita':4,'Little Italy':4,'Roosevelt Island':4,
 'Gramercy Park':3,'Financial District':3,'Civic Center':3,'Stuyvesant Town/Pcv':3,'West Village':3,'Midtown':3,'East Harlem':3,'Battery Park City':3,
 'Midtown West':2,'Chelsea':2,'Lower East Side':2,'Greenwich Village':2,'East Village':2,'Upper West Side':2,'Morningside Heights':2,
 'Central Harlem':2,'West Harlem':2,'Hamilton Heights':2,'Washington Heights':2,'Inwood':2,'Marble Hill':2,
 'Midtown East':1,'Upper East Side':1,'Astoria':2,'Long Island City':3}
df = pd.read_pickle(sys.argv[1]); t='a_GroupTimeStamp'
df['n']=df.Neighborhood.str.strip().replace({'DUMBO':'Dumbo','Stuyvesant Town/PCV':'Stuyvesant Town/Pcv'})
for label, ts in [('Dec 9 2:14pm', df[t][df[t]<='2026-12-09 23:59'].max()), ('Dec 14 9am', df[t].max()), ('Sep avg', None)]:
    if ts is None:
        s=df[(df[t]>='2026-09-01')&(df[t]<'2026-10-01')].groupby([t,'n']).Qty_Agents.sum().groupby('n').mean()
    else:
        s=df[df[t]==ts].groupby('n').Qty_Agents.sum()
    s=s[s>0]; need=(s*s.index.map(lambda k:R.get(k,1)))
    print(f"\n{label}: agents {s.sum():.0f} in {len(s)} nbhds -> accounts-neighborhoods needed {need.sum():.0f}; old 1:1 = {s.sum():.0f}")
    if label=='Dec 9 2:14pm':
        top=pd.DataFrame({'agents':s,'ratio':s.index.map(lambda k:R.get(k,1)),'accounts':need}).sort_values('accounts',ascending=False)
        print(top.head(15).to_string())
