import json,math
L=json.load(open('lines.json'))
def hav(a,b):
    lo1,la1=a;lo2,la2=b;p=math.pi/180
    h=math.sin((la2-la1)*p/2)**2+math.cos(la1*p)*math.cos(la2*p)*math.sin((lo2-lo1)*p/2)**2
    return 3958.8*2*math.asin(math.sqrt(h))
def proj(line,cum,pt):
    best=(1e9,0)
    for i,(a,b) in enumerate(zip(line,line[1:])):
        kx=math.cos(math.radians(a[1]))
        ax,ay,bx,by,px,py=a[0]*kx,a[1],b[0]*kx,b[1],pt[0]*kx,pt[1]
        dx,dy=bx-ax,by-ay;L2=dx*dx+dy*dy or 1e-12
        t=max(0,min(1,((px-ax)*dx+(py-ay)*dy)/L2))
        q=(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);d=hav(q,pt)
        if d<best[0]:best=(d,cum[i]+hav(a,b)*t)
    return best
# name, st, lat, lon, size(3 city,2 town,1 limited)
T=[('San Francisco','CA',37.7749,-122.4194,3),('Oakland','CA',37.8044,-122.2712,3),('Tracy','CA',37.7397,-121.4252,2),('Modesto','CA',37.6391,-120.9969,3),('Merced','CA',37.3022,-120.483,3),('Fresno','CA',36.7378,-119.7871,3),('Tulare','CA',36.2077,-119.3473,2),('Santa Nella','CA',37.0974,-121.0158,1),('Kettleman City','CA',36.0083,-119.9618,1),('Lost Hills','CA',35.6163,-119.6943,1),('Buttonwillow','CA',35.4005,-119.4695,1),('Bakersfield','CA',35.3733,-119.0187,3),('Tehachapi','CA',35.1322,-118.449,2),('Mojave','CA',35.0525,-118.1739,1),('Barstow','CA',34.8958,-117.0173,2),('Ludlow','CA',34.7208,-116.1625,1),('Needles','CA',34.8481,-114.6141,2),('Kingman','AZ',35.1894,-114.053,2),('Seligman','AZ',35.3256,-112.8738,1),('Williams','AZ',35.2495,-112.191,2),('Flagstaff','AZ',35.1983,-111.6513,3),('Winslow','AZ',35.0242,-110.6974,2),('Holbrook','AZ',34.9022,-110.1582,2),('Gallup','NM',35.5281,-108.7426,2),('Grants','NM',35.1473,-107.8514,2),('Albuquerque','NM',35.0844,-106.6504,3),('Moriarty','NM',34.9901,-106.0492,1),('Santa Rosa','NM',34.9387,-104.6825,2),('Tucumcari','NM',35.1717,-103.725,2),('Amarillo','TX',35.222,-101.8313,3),('Shamrock','TX',35.2143,-100.249,1),('Elk City','OK',35.412,-99.4043,2),('Clinton','OK',35.5159,-98.9673,2),('Weatherford','OK',35.5262,-98.7076,2),('Oklahoma City','OK',35.4676,-97.5164,3),('Guthrie','OK',35.8789,-97.4253,2),('Perry','OK',36.2895,-97.2881,1),('Blackwell','OK',36.8045,-97.2828,1),('Wichita','KS',37.6872,-97.3301,3),('El Dorado','KS',37.8172,-96.8623,2),('Emporia','KS',38.4039,-96.1817,2),('Ottawa','KS',38.6158,-95.2678,2),('Kansas City','MO',39.0997,-94.5786,3),('St. Joseph','MO',39.7675,-94.8467,2),('Rock Port','MO',40.4111,-95.5153,1),('Council Bluffs','IA',41.2619,-95.8608,3),('Omaha','NE',41.2565,-95.9345,3),('Missouri Valley','IA',41.5564,-95.8875,1),('Onawa','IA',42.0261,-96.0975,1),('Sioux City','IA',42.4963,-96.4049,3),('Elk Point','SD',42.6833,-96.6837,1),('Beresford','SD',43.0805,-96.7737,1),('Sioux Falls','SD',43.5446,-96.7311,3),
('Vallejo','CA',38.1041,-122.2566,3),('Fairfield','CA',38.2494,-122.04,3),('Davis','CA',38.5449,-121.7405,2),('Sacramento','CA',38.5816,-121.4944,3),('Auburn','CA',38.8966,-121.0769,2),('Colfax','CA',39.1007,-120.9533,1),('Truckee','CA',39.328,-120.1833,2),('Reno','NV',39.5296,-119.8138,3),('Fernley','NV',39.608,-119.2518,2),('Lovelock','NV',40.1793,-118.4735,1),('Winnemucca','NV',40.973,-117.7357,2),('Battle Mountain','NV',40.6421,-116.9343,1),('Elko','NV',40.8324,-115.7631,2),('Wells','NV',41.1116,-114.9645,1),('West Wendover','NV',40.7391,-114.0731,2),('Salt Lake City','UT',40.7608,-111.891,3),('Park City','UT',40.6461,-111.498,2),('Evanston','WY',41.2683,-110.9632,2),('Green River','WY',41.5286,-109.4662,2),('Rock Springs','WY',41.5875,-109.2029,2),('Rawlins','WY',41.7911,-107.2387,2),('Laramie','WY',41.3114,-105.5911,2),('Cheyenne','WY',41.14,-104.8202,3),('Pine Bluffs','WY',41.1797,-104.0691,1),('Kimball','NE',41.2358,-103.663,1),('Sidney','NE',41.1428,-102.9779,2),('Ogallala','NE',41.128,-101.7196,2),('North Platte','NE',41.1239,-100.7654,2),('Lexington','NE',40.7808,-99.7415,2),('Kearney','NE',40.6993,-99.0817,2),('Grand Island','NE',40.925,-98.342,3),('York','NE',40.8681,-97.592,2),('Lincoln','NE',40.8136,-96.7026,3)]
def tz(st,lon,name):
    if st in('CA',):return -8
    if st=='NV':return -7 if name=='West Wendover' else -8
    if st in('AZ','NM','UT','WY'):return -7
    if st=='NE':return -7 if lon<-101.3 else -6
    return -6
# summits / hazard points: name, lat, lon, ft(or 0), kind g=grade w=wind, note
SP=[('Tehachapi Pass',35.106,-118.30,4064,'g'),('Ash Fork Hill',35.225,-112.45,0,'g'),('I‑40 high point',35.19,-111.55,7335,'g'),('Continental Divide',35.42,-108.30,7275,'g'),('Tijeras Canyon',35.07,-106.36,7000,'g'),('Clines Corners',35.01,-105.67,0,'w'),
('Donner Summit',39.34,-120.34,7227,'g'),('Emigrant Pass',40.66,-116.30,6114,'g'),('Pequop Summit',41.04,-114.58,6967,'g'),('Parleys Summit',40.705,-111.62,7120,'g'),('Continental Divide',41.73,-107.62,7000,'g'),('Elk Mountain / Arlington',41.69,-106.30,0,'w'),('Sherman Summit',41.23,-105.43,8640,'g')]
# hazard notes by stretch: [from town, to town, grade, wind, snow, note]
HZ={'south':[('San Francisco','Bakersfield',0,0,0,'Flat Central Valley on I‑5; services are sparse between Santa Nella and Buttonwillow. Dense tule fog Dec–Jan can drop visibility to near zero.'),('Bakersfield','Barstow',2,2,1,'CA‑58 over Tehachapi Pass (4,064 ft): sustained ~5–6% climb, strong crosswinds by the wind farms, occasional summit snow.'),('Barstow','Needles',0,1,0,'Mojave Desert: gentle grades, long gaps between services. Fuel in Barstow.'),('Needles','Kingman',1,1,0,'Long steady climb from the Colorado River (~500 ft) to Kingman (~3,300 ft). Moderate, not steep.'),('Kingman','Flagstaff',2,1,2,'Climbs to ~7,000 ft. Ash Fork Hill eastbound is ~6% for several miles, the steepest climb on this route. Snow and ice near Williams/Flagstaff; I‑40 closes here a few times a winter.'),('Flagstaff','Gallup',1,1,2,'I‑40 high point (7,335 ft) east of Flagstaff, then a long gentle descent. Crosswinds across the Painted Desert.'),('Gallup','Albuquerque',1,1,1,'Continental Divide (7,275 ft) is a gentle crest; the Nine Mile Hill descent into Albuquerque is long but moderate.'),('Albuquerque','Tucumcari',1,2,2,'Tijeras Canyon climbs to ~7,000 ft on moderate grades. Clines Corners is known for high wind, blowing snow and closures.'),('Tucumcari','Oklahoma City',0,2,1,'Flat high plains: strong crosswinds, ground blizzards and ice storms possible.'),('Oklahoma City','Kansas City',0,1,1,'Flat to gently rolling on I‑35 (Kansas Turnpike tolls). Ice storms possible.'),('Kansas City','Omaha',0,1,1,'I‑29 up the Missouri River valley: flat.'),('Omaha','Sioux Falls',0,2,2,'Flat open farmland. Blizzards and ground blizzards can cut visibility fast.')],
'north':[('San Francisco','Sacramento',0,0,0,'Flat; tule fog Dec–Jan.'),('Sacramento','Reno',2,1,2,'Donner Summit (7,227 ft): sustained 5–6% grades both sides. Caltrans chain controls (R1–R3) are frequent and I‑80 closes in storms.'),('Reno','Elko',1,1,1,'Several passes across the Great Basin on moderate grades; Emigrant Pass 6,114 ft. Long gaps between services.'),('Elko','West Wendover',2,1,2,'Pequop Summit (6,967 ft) and Silver Zone Pass: 5–6% grades, frequent snow.'),('West Wendover','Salt Lake City',0,2,0,'Bonneville Salt Flats: dead flat, strong crosswinds.'),('Salt Lake City','Evanston',2,1,2,'Parleys Canyon: ~6% sustained climb to 7,120 ft. Snow common; chain laws can apply.'),('Evanston','Rawlins',1,2,2,'High plateau above 6,500 ft across the Continental Divide: wind, blowing snow, frequent closures.'),('Rawlins','Laramie',1,2,2,'Arlington / Elk Mountain is one of the worst winter wind corridors in the country. WYDOT often closes it to light, high-profile vehicles (your van counts).'),('Laramie','Cheyenne',2,2,2,'Sherman Summit (8,640 ft), the highest point on I‑80: ~5% grades, extreme wind, frequent full closures.'),('Cheyenne','North Platte',0,2,1,'Rolling high plains with strong wind.'),('North Platte','Omaha',0,1,1,'Flat Platte River valley.'),('Omaha','Sioux Falls',0,2,2,'Flat open farmland. Blizzards and ground blizzards can cut visibility fast.')]}
if __name__=='__main__':
    out={}
    for k,line in L.items():
        cum=[0]
        for a,b in zip(line,line[1:]):cum.append(cum[-1]+hav(a,b))
        towns=[]
        for n,st,la,lo,sz in T:
            d,m=proj(line,cum,(lo,la))
            if d<12:towns.append([n,st,round(m,1),la,lo,sz,tz(st,lo,n)])
        towns.sort(key=lambda x:x[2])
        tm={t[0]:t[2] for t in towns}
        sp=[]
        for n,la,lo,ft,kd in SP:
            d,m=proj(line,cum,(lo,la))
            if d<8:sp.append([n,round(m,1),la,lo,ft,kd])
        hz=[[tm[a],tm[b],g,w,s,note] for a,b,g,w,s,note in HZ[k]]
        out[k]={'line':[[round(p[0],3),round(p[1],3)] for p in line],'cum':[round(c,1) for c in cum],'towns':towns,'spots':sp,'hz':hz}
        print(k,round(cum[-1]),len(towns),[t[0]+':'+str(int(t[2])) for t in towns])
        print('  spots',[(s[0],int(s[1])) for s in sp])
    json.dump(out,open('routes.json','w'),separators=(',',':'))
    import os;print(os.path.getsize('routes.json'))
