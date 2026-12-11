import json,math,sys,os
sys.argv=['x'];src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'route.py')).read().split("ROUTES={")[0].replace("pen=1.0 if pr.get('name') in allowed else 4.0","pen=1.0 if pr.get('name') in allowed else 2.0").replace("if d<3:adj[k].append((o,d*3));adj[o].append((k,d*3))","if d<GAP:adj[k].append((o,d*1.3));adj[o].append((k,d*1.3))").replace("for dx in(-1,0,1):","for dx in range(-3,4):").replace("for dy in(-1,0,1):","for dy in range(-3,4):");GAP=20;exec(src)
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));from data import proj
L=json.load(open('lines.json'))
cums={k:[0] for k in L}
for k,l in L.items():
    for a,b in zip(l,l[1:]):cums[k].append(cums[k][-1]+hav(a,b))
ALTS=[
('south','CA‑99 via Fresno',['99','120','205','580','80','58'],[(-121.43,37.74),(-120.997,37.639),(-119.787,36.738),(-119.0187,35.3733)],'Parallels I‑5 through Modesto, Fresno and Bakersfield. Far more towns, fuel and motels; busier traffic. Same tule-fog risk.',[0,0,0]),
('south','US‑54 shortcut via Dalhart & Liberal',['54'],[(-103.725,35.1717),(-102.513,36.059),(-100.921,37.043),(-98.737,37.648),(-97.3301,37.6872)],'Cuts the Amarillo/Oklahoma City corner. Much shorter, but mostly two-lane across open high plains: strong crosswinds, ground blizzards, long gaps between services.',[0,2,1]),
('south','US‑81 north via Salina, York & Yankton',['81','135','70','80','29','90'],[(-97.3301,37.6872),(-97.345,38.0467),(-97.6642,38.3708),(-97.6114,38.8403),(-97.7067,39.1219),(-97.6625,39.5708),(-97.6325,39.8247),(-97.5864,40.1664),(-97.5953,40.5267),(-97.592,40.8681),(-97.3684,41.4297),(-97.4553,41.8281),(-97.417,42.0283),(-97.527,42.199),(-97.60,42.36),(-97.50,42.73),(-97.3973,42.8711),(-97.4381,43.3525),(-97.3889,43.7247),(-97.073,43.645),(-96.7311,43.5446)],'Skips Kansas City and Omaha. Shorter; mix of four-lane and two-lane through farm towns. Flat, open to wind and blowing snow.',[0,2,2]),
('north','CA‑70 Feather River + US‑395 (low route around Donner)',['70','99','395','149','80','5'],[(-121.4944,38.5816),(-121.556,39.514),(-120.947,39.937),(-120.043,39.802),(-119.8138,39.5296)],'Follows the Feather River Canyon over Beckwourth Pass (5,221 ft) instead of Donner (7,227 ft). Gentler grades and less chain control, but longer, two-lane canyon with rockfall in storms.',[1,1,1]),
('north','US‑287 / I‑25 / I‑76 via Fort Collins (skips Sherman Summit)',['287','25','76','80'],[(-105.5911,41.3114),(-105.0844,40.5853),(-104.8,40.42),(-103.80,40.25),(-102.07,41.07)],'Avoids I‑80 between Laramie and Big Springs, including Sherman Summit (8,640 ft). US‑287 is still high and windy, so check WYDOT and CDOT before choosing it.',[1,2,2]),
('north','US‑30 Lincoln Highway to Missouri Valley',['30','80','29'],[(-99.0817,40.6993),(-98.342,40.925),(-97.368,41.429),(-96.498,41.433),(-95.8875,41.5564)],'Two- and four-lane parallel to I‑80 through Grand Island, Columbus and Fremont. Skips Omaha traffic; good backup if I‑80 is blocked.',[0,1,1]),
('north','US‑81 York → Norfolk → Yankton',['81','90','29'],[(-97.592,40.8681),(-97.3684,41.4297),(-97.4553,41.8281),(-97.417,42.0283),(-97.527,42.199),(-97.60,42.36),(-97.50,42.73),(-97.3973,42.8711),(-97.4381,43.3525),(-97.3889,43.7247),(-97.073,43.645),(-96.7311,43.5446)],'Shortcut north across Nebraska that skips Omaha and Sioux City. Mostly four-lane expressway; open to wind and blowing snow.',[0,2,2]),
]
# speed factor: how fast each alternate drives relative to the main route (two-lane roads, towns, canyons)
SF={'CA‑99':0.95,'US‑54':0.88,'US‑81':0.9,'CA‑70':0.78,'US‑287':0.88,'US‑30':0.85}
out=[]
for k,name,allowed,wps,note,risk in ALTS:
    nodes,adj=build(set(allowed));line=[]
    for a,b in zip(wps,wps[1:]):
        p=path(nodes,adj,nearest(nodes,a),nearest(nodes,b))
        if p is None or sum(hav(x,y) for x,y in zip(p,p[1:]))>1.3*hav(a,b)+3:p=[a,b]
        line+=p if not line else p[1:]
    ln=sum(hav(a,b) for a,b in zip(line,line[1:]))

    d0,m0=proj(L[k],cums[k],line[0]);d1,m1=proj(L[k],cums[k],line[-1])
    main=m1-m0;print(k,name,'alt',round(ln),'main',round(main),'delta',round(ln-main),'join',round(m0),round(m1),round(d0,1),round(d1,1),len(line))
    out.append({'r':k,'n':name,'note':note,'risk':risk,'m0':round(m0,1),'m1':round(m1,1),'mi':round(ln,1),'main':round(main,1),'line':[[round(x,3),round(y,3)] for x,y in line],'sf':SF.get(name.split(' ')[0],0.9)})
json.dump(out,open('alts.json','w'),separators=(',',':'))
