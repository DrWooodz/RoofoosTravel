import json,heapq,math,sys
R=json.load(open('work/ne_10m_roads.geojson'))
def hav(a,b):
    lo1,la1=a;lo2,la2=b;p=math.pi/180
    h=math.sin((la2-la1)*p/2)**2+math.cos(la1*p)*math.cos(la2*p)*math.sin((lo2-lo1)*p/2)**2
    return 3958.8*2*math.asin(math.sqrt(h))
def build(allowed):
    nodes={};adj={}
    def key(pt):return (round(pt[0],3),round(pt[1],3))
    for f in R['features']:
        pr=f['properties']
        if pr.get('sov_a3')!='USA':continue
        pen=1.0 if pr.get('name') in allowed else 4.0
        g=f['geometry'];lines=g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']]
        for ln in lines:
            for a,b in zip(ln,ln[1:]):
                ka,kb=key(a),key(b);nodes[ka]=a;nodes[kb]=b
                d=hav(a,b)*pen;adj.setdefault(ka,[]).append((kb,d));adj.setdefault(kb,[]).append((ka,d))
    # bridge near-gaps (<3 mi) between endpoints of different pieces
    ks=list(nodes);grid={}
    for k in ks:grid.setdefault((int(k[0]*10),int(k[1]*10)),[]).append(k)
    for k in ks:
        if len(adj[k])>1:continue
        gx,gy=int(k[0]*10),int(k[1]*10)
        for dx in(-1,0,1):
            for dy in(-1,0,1):
                for o in grid.get((gx+dx,gy+dy),[]):
                    if o!=k:
                        d=hav(nodes[k],nodes[o])
                        if d<3:adj[k].append((o,d*3));adj[o].append((k,d*3))
    return nodes,adj
def nearest(nodes,pt,adj=None):return min(nodes,key=lambda k:hav(nodes[k],pt))
def path(nodes,adj,s,t):
    dist={s:0};prev={};pq=[(0,s)]
    while pq:
        d,u=heapq.heappop(pq)
        if u==t:break
        if d>dist[u]:continue
        for v,w in adj[u]:
            nd=d+w
            if nd<dist.get(v,1e18):dist[v]=nd;prev[v]=u;heapq.heappush(pq,(nd,v))
    if t not in dist:return None
    out=[t]
    while out[-1]!=s:out.append(prev[out[-1]])
    return [nodes[k] for k in reversed(out)]
ROUTES={
'south':(['80','580','5','58','99','40','35','335','29','680','480','129'],[(-122.4194,37.7749),(-117.0173,34.8958),(-114.053,35.1894),(-111.6513,35.1983),(-106.6504,35.0844),(-101.8313,35.222),(-97.5164,35.4676),(-97.3301,37.6872),(-94.5786,39.0997),(-95.9345,41.2565),(-96.4049,42.4963),(-96.7311,43.5446)]),
'north':(['80','29','680','480','129'],[(-122.4194,37.7749),(-121.4944,38.5816),(-119.8138,39.5296),(-115.7631,40.8324),(-111.891,40.7608),(-107.2387,41.7911),(-104.8202,41.14),(-100.7654,41.1239),(-95.9345,41.2565),(-96.4049,42.4963),(-96.7311,43.5446)])}
out={}
for k,(allowed,wps) in ROUTES.items():
    nodes,adj=build(set(allowed));line=[]
    for a,b in zip(wps,wps[1:]):
        p=path(nodes,adj,nearest(nodes,a),nearest(nodes,b))
        if p is None:print(k,'NO PATH',a,b);sys.exit(1)
        seg=sum(hav(x,y) for x,y in zip(p,p[1:]));print(k,a,b,round(seg))
        line+=p if not line else p[1:]
    tot=sum(hav(x,y) for x,y in zip(line,line[1:]));print(k,'TOTAL',round(tot),len(line))
    out[k]=line
json.dump(out,open('lines.json','w'))
