import sys, re, pandas as pd, numpy as np
pd.set_option('display.width',220)
leads=pd.read_pickle(sys.argv[1]); snaps=pd.read_pickle(sys.argv[2]); ratios=pd.read_excel(sys.argv[3])
A='Enquiries_ENQUIRIESAGENTS|AgentAssigned::Name_Full'
se=leads[(leads.ReferredBy=='Street Easy')&(leads.Role!='Spam')].copy()
# map SE (sub)neighborhood -> parent via Derek's sheet
m={}
for _,r in ratios.iterrows():
    nb=str(r['Neighborhood']).strip().title(); m[nb.lower()]=nb
    if isinstance(r['Sub Neighborhood'],str): m[r['Sub Neighborhood'].strip().lower()]=nb
m.update({'dumbo':'Dumbo','noho':'Greenwich Village','nomad':'Flatiron','kips bay':'Midtown East','murray hill':'Midtown East',
          'hudson yards':'Midtown West',"hell's kitchen":'Midtown West','west chelsea':'Chelsea','two bridges':'Lower East Side',
          'hudson square':'Soho','fulton/seaport':'Financial District','turtle bay':'Midtown East','sutton place':'Midtown East',
          'beekman':'Midtown East','lenox hill':'Upper East Side','yorkville':'Upper East Side','carnegie hill':'Upper East Side',
          'lincoln square':'Upper West Side','manhattan valley':'Upper West Side','stuyvesant town/pcv':'Stuyvesant Town/Pcv'})
def first_parent(s):
    if not isinstance(s,str): return None
    for part in re.split(r'[,\n\r]+',s):
        p=part.strip().lower()
        if p: return m.get(p, part.strip().title())
se['nb']=se.Neighborhoods_List.map(first_parent)
se['under500']=se.PriceRange_To<500000
se['self']=se.Name_Full_Originator==se[A]
weeks=(se.Record_CreatedTimestamp.max()-se.Record_CreatedTimestamp.min()).days/7
print(f"SE non-spam leads {len(se)} over {weeks:.0f} weeks; mapped nbhd {se.nb.notna().mean():.0%}; originator==assignee {se.self.mean():.0%}")
# demand: avg agents on per nbhd over same window (snapshots Jun-Dec only in export2; use export1 for 12m)
t='a_GroupTimeStamp'
sn=snaps[snaps[t]>=se.Record_CreatedTimestamp.min()].copy()
sn['nb']=sn['Neighborhood|ParentOrSelf'].fillna(sn.Neighborhood).str.strip().replace({'DUMBO':'Dumbo'}).str.title()
agents=sn.groupby([t,'nb']).Qty_Agents.sum().unstack(fill_value=0).mean()
R={str(k).strip().title():v for k,v in ratios.groupby(ratios['Neighborhood'].astype(str).str.strip())['Ratio'].first().items()}
g=se.groupby('nb').agg(leads=('nb','size'),under500=('under500','mean'),unassigned=(A,lambda x:x.isna().mean()),accounts=('Name_Full_Originator','nunique'))
g['leads_wk']=g.leads/weeks; g['avg_agents']=agents.reindex(g.index).fillna(0)
g['leads_per_agent_wk']=(g.leads_wk/g.avg_agents.replace(0,np.nan))
g['derek_ratio']=g.index.map(lambda k:R.get(k))
g=g.sort_values('leads',ascending=False).round(2)
g.to_csv(sys.argv[4]+'/leads-by-neighborhood.csv')
print(g.head(40).to_string())
# originator profile
o=se.groupby('Name_Full_Originator').agg(leads=('nb','size'),nbhds=('nb','nunique'),selfpct=('self','mean'),
   first=('Record_CreatedTimestamp','min'),last=('Record_CreatedTimestamp','max')).sort_values('leads',ascending=False)
o.to_csv(sys.argv[4]+'/leads-by-source-account.csv'); print(o.head(30).round(2).to_string())
h=g[(g.avg_agents>=0.8)&(g.leads>=30)].dropna(subset=['derek_ratio'])
print("\nrank corr Derek ratio vs leads/agent/wk:", round(h.derek_ratio.rank().corr(h.leads_per_agent_wk.rank()),2), "n=",len(h))
print(h.groupby('derek_ratio').leads_per_agent_wk.median().round(2).to_dict())
o2=se.groupby(['Name_Full_Originator']).nb.nunique().describe().round(1).to_dict(); print("nbhds per account", o2)
mon=se.groupby([se.Record_CreatedTimestamp.dt.to_period('M'),'Name_Full_Originator']).size().unstack(0).notna().sum(axis=1)
print("accounts active (any lead) per month:", se.groupby(se.Record_CreatedTimestamp.dt.to_period('M')).Name_Full_Originator.nunique().to_dict())
