import json,sys,urllib.request,urllib.parse,time
from concurrent.futures import ThreadPoolExecutor
A='https://api.gbif.org/v1/species'
def get(u):
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'plant-index-builder/1.0'}),timeout=60) as r: return json.load(r)
        except Exception as e:
            if k==4: raise
            time.sleep(2*(k+1))
D=sys.argv[1]
fams=[l.strip() for l in open(D+'/families.txt')]
def fam(f):
    r=get(f'{A}/match?rank=FAMILY&strict=true&kingdom=Plantae&name='+urllib.parse.quote(f)); return f,[r.get(k) for k in('phylum','class','order','family','matchType')]
with ThreadPoolExecutor(6) as ex: F=dict(ex.map(fam,fams))
json.dump(F,open(D+'/gbif/families.json','w'))
out={}
for p in('Bryophyta','Marchantiophyta','Anthocerotophyta'):
    key=get(f'{A}/match?rank=PHYLUM&kingdom=Plantae&name='+p)['usageKey']
    base=f'{A}/search?datasetKey=d7dddbf4-2cf0-4f39-9b2a-bb099caae36c&highertaxonKey={key}&rank=SPECIES&status=ACCEPTED&limit=1000&offset='
    n=get(base+'0')['count']; 
    with ThreadPoolExecutor(4) as ex: pages=list(ex.map(lambda o:get(base+str(o))['results'],range(0,n,1000)))
    out[p]=[[x['key'],x.get('canonicalName'),x.get('authorship','').strip(),x.get('class'),x.get('order'),x.get('family'),x.get('genus'),x.get('extinct')] for q in pages for x in q]; print(p,key,n,len(out[p]),out[p][:2])
json.dump(out,open(D+'/gbif/bryo.json','w'))
import collections; print(collections.Counter((v[0],v[1]) for v in F.values())); print([k for k,v in F.items() if v[4]!='EXACT' or not v[2]])
