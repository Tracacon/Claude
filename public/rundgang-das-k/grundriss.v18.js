/* Event overlay governs visitor use; the uncropped architectural plan supplies the restaurant boundary. */
globalThis.DasK = (() => {
  // January overlay: stage behind stands 17/4/5/3, facing the hall (+z).
  const stageBase = { id:"stage", kind:"stage", x: 28.25, z: .62, w: 8.25, d: 1.14, h: 1.50 };
  const baseRegions = [
    { id:"entrance", x: 0, z: 7.5, w: 2.5, d: 10.5, name: "Eingang", tone: "entry" },
    { id:"plaza", x: 0, z: 17.65, w: 6.65, d: 4.85, name: "Vorplatz", tone: "plaza" },
    { id:"foyer", x: 0, z: 2.5, w: 22, d: 5, name: "Foyer", tone: "hall", label:"Foyer · Hauptfläche" },
    { id:"foyer-south", x: 5.5, z: 7.5, w: 16.5, d: 2.5, name: "Foyer", tone: "hall", label:"Foyer · zu den Seitentüren" },
    { id:"foyer-turn", x: 2.5, z: 7.5, w: 3, d: 0.4, name: "Foyer", tone: "hall", label:"Foyer · an der Rundung" },
    { id:"exit", x: 11, z: 10, w: 2.75, d: 7, name: "Ausgangsraum", tone: "exit" },
    { id:"exit-landing", x: 11, z: 17, w: 2.75, d: 1.25, name:"Ausgang", tone:"plaza" },
    { id:"hall", x: 22, z: 2.5, w: 13, d: 6, name: "Festsaal", tone: "festsaal", label:"Festsaal · Hauptfläche" },
    { id:"hall-north", x: 22, z: 0, w: 13, d: 2.5, name: "Festsaal", tone: "festsaal", label:"Festsaal · Bühnenseite" },
    { id:"hall-center", x: 22, z: 8.5, w: 10.5, d: 2, name: "Festsaal", tone: "festsaal", label:"Festsaal · Übergang" },
    { id:"hall-rear", x: 24.75, z: 10.5, w: 7.75, d: 5.25, name: "Festsaal", tone: "festsaal", label:"Festsaal · Händlerbereich zur Chill Area" },
    { id:"trade-in", x: 15.55, z: 10, w: 1.5, d: 1, name: "Trade Area", tone: "trade", label:"Trade Area · Zugang vom Foyer" },
    { id:"trade", x: 14.25, z: 11, w: 3.25, d: 5.75, name: "Trade Area", tone: "trade" },
    { id:"trade-out", x: 15.8, z: 16.75, w: 1.7, d: 1.25, name: "Trade Area", tone: "trade", label:"Trade Area · zum Catering" },
    // The marked overlay cuts through the restaurant; extend its public dining room,
    // not the kitchen/service core above it, from the uncropped venue plan.
    { id:"food", x: 14.25, z: 18, w: 9.25, d: 4.65, name: "Drinks & Food", tone: "food", label:"Restaurant · Drinks & Food" },
    { id:"food-chill", x: 23.5, z: 18, w: 2.8, d: 2.25, name: "Drinks & Food", tone: "entry", label:"Drinks & Food · zur Chill Area" },
    { id:"chill", x: 26.3, z: 15.75, w: 3.25, d: 4.5, name: "Chill Area", tone: "chill" },
  ];

  // Markings mapped with the existing table anchors. Keep the notches
  // in the seller strips so nearby public aisles stay open.
  const westX=p=>.016565913*p-8.100605;
  const hallX=p=>.015795891*p-6.701192;
  const westZ=p=>.016584538*p-15.680015;
  function hallZ(p){
    if(p<=1444)return 8.315+(p-1444)*.016833333;
    if(p<=1549)return 8.315+(p-1444)*(9.877-8.315)/(1549-1444);
    if(p<=1620)return 9.877+(p-1549)*(10.925-9.877)/(1620-1549);
    return 10.925+(p-1620)*(15.75-10.925)/(1905-1620);
  }
  function planRect(left,top,right,bottom,west){
    const xx=west?westX:hallX, zz=west?westZ:hallZ;
    const x=Math.max(0,xx(left)),z=zz(top);
    return {x,z,w:xx(right)-x,d:zz(bottom)-z};
  }
  const dealerZones=[
    ["foyer-33-kopf",481,1024,657,1093,true],
    ["foyer-33-wand",485,1093,548,1340,true],
    ["foyer-19-insel",718,1297,814,1414,true],
    ["foyer-7",1064,1025,1146,1123,true],
    ["foyer-18",1146,1082,1330,1124,true],
    ["foyer-6",1590,1082,1708,1124,true],
    ["foyer-mitte",1013,1268,1630,1374,true,true],
    ["foyer-fuenferreihe",845,1512,1146,1556,true],
    ["foyer-trade-wand",1484,1524,1784,1557,true],
    ["stage-dealer-back",1871,1024,2473,1077,false,true],
    ["festsaal-mitte",1918,1218,2457,1317,false,true],
    ["festsaal-aussenwand",2590,1097,2640,1451,false],
    ["festsaal-30",1970,1458,2069,1599,false],
    ["festsaal-15-bis-28",2012,1598,2069,1905,false],
    ["festsaal-15-bis-28-fuss",2068,1880,2091,1905,false],
    ["festsaal-insel-nord",2215,1456,2313,1554,false],
    ["festsaal-11",2456,1453,2492,1637,false],
    ["festsaal-insel-sued",2215,1693,2313,1792,false],
    ["festsaal-20-22",2458,1724,2497,1905,false],
  ].map(([id,left,top,right,bottom,west,sign])=>({
    id,name:"Nur für Händler",...planRect(left,top,right,bottom,west),sign:!!sign,
  }));
  // Dark technical booth beside the glazed wall, between the hall sections.
  const regie=planRect(2496,1391,2591,1451,false);
  const restrictedAt=(x,z)=>dealerZones.find(zone=>x>=zone.x&&x<=zone.x+zone.w&&z>=zone.z&&z<=zone.z+zone.d);

  // Keep the existing movement/furniture scale stable while reconciling footprints.
  // Expanding the visitor map must not resize every booth, door, and walking speed.
  const metresPerUnit=2.1595871264;
  // One staircase on each short edge. The highest tread meets the deck;
  // the lower treads run outward, parallel to the stage's long axis.
  function stageSteps({x,z,w,d,h}){
    const risers=Math.max(2,Math.ceil(h/.19));
    const tread=Math.min(.26/metresPerUnit,.86/(risers-1));
    const width=Math.min(.54,d);
    return [-1,1].flatMap(side=>Array.from({length:risers-1},(_,i)=>({
      x:side<0?x-(i+1)*tread:x+w+i*tread,
      z:z+(d-width)/2,w:tread,d:width,h:h*(risers-1-i)/risers,
    })));
  }
  const ceiling={foyer:4, festsaal:5.4, canopy:2.9, side:3.1};

  // The concrete stair enclosure rounds the inside turn from the entrance into the foyer.
  const entryCurve={x:2.5,z:7.9,w:1.55,d:1.36,name:"Foyer",tone:"hall"};
  entryCurve.arc=Array.from({length:25},(_,i)=>{
    const angle=i*Math.PI/48;
    return [entryCurve.x+entryCurve.w*(1-Math.cos(angle)),entryCurve.z+entryCurve.d*(1-Math.sin(angle))];
  });
  const cloakroomBase={x:4.15,z:1.32,w:5.2,d:1.18,height:2.46};
  const coatCounter={
    id:"coat-counter",kind:"coat-counter",
    x:cloakroomBase.x+cloakroomBase.w/2,z:cloakroomBase.z+cloakroomBase.d+.07,
    w:cloakroomBase.w-.21,d:.60/metresPerUnit,
  };
  // Four double doors in the first wall run; a fifth beyond the folded-panel recess.
  // From inside the Festsaal the leaves swing outward towards the foyer (negative x).
  const hallDoors=[
    [2.50,3.54,3.015,1.76],
    [3.54,4.74,4.14,1.82],
    [4.74,5.94,5.33,1.82],
    [5.94,7.23,6.53,1.86],
    [7.23,10.00,9.12,1.88],
  ].map(([from,to,center,width],i)=>({
    id:"festsaal-foyer-"+(i+1),label:"Festsaal · Tür "+(i+1)+" zum Foyer",
    area:"foyer",axis:"x",at:22,from,to,center,width,span:true,
    height:ceiling.festsaal,head:2.41,finish:"wood",leaves:2,opens:-1,sign:true,
  }));
  const basePartitions=[
    ...hallDoors,
    // Actual exterior door openings serve as landmarks. The garden and
    // service paths outside those doors are not part of this visit.
    {id:"festsaal-aussen-nord",label:"Festsaal · Außendoppeltür an der Fensterfront",area:"hall-north",axis:"x",at:35,from:1.04,to:2.41,center:1.73,width:2.15,height:ceiling.festsaal,finish:"glass",span:true,leaves:2,opens:1},
    {id:"festsaal-aussen-sued",label:"Festsaal · Außendoppeltür neben dem Händlergang",area:"hall-rear",axis:"x",at:32.5,from:10.91,to:12.06,center:11.49,width:1.96,height:ceiling.festsaal,finish:"glass",span:true,leaves:2,opens:1},
    {id:"entrance-foyer",label:"Eingang · linke Glasdoppeltür",area:"entrance",axis:"z",at:10.12,from:0,to:1.15,center:.575,width:2.14,height:ceiling.foyer,finish:"glass",span:true,leaves:2,opens:1},
    {id:"entrance-foyer-right",label:"Eingang · rechte Glasdoppeltür",area:"entrance",axis:"z",at:10.12,from:1.15,to:2.5,center:1.825,width:2.30,height:ceiling.foyer,finish:"glass",span:true,leaves:2,opens:1},
    {id:"trade-foyer",label:"Foyer · bündige Tür zur Trade Area",area:"trade-in",axis:"z",at:10,from:15.55,to:17.05,center:16.05,width:1.24,height:ceiling.foyer,head:2.25,finish:"wood",flush:true,leaves:1,opens:1},
    // Detail plan: the door is on the left of the bar return, clear of the counter.
    {id:"trade-food",leafColor:"#eeeae4",wallColor:"#e6e3df",label:"Trade Area · Drinks & Food",area:"trade-out",axis:"z",at:18,from:15.8,to:17.5,center:16.25,width:1.48,height:ceiling.side,finish:"wood",leaves:1,opens:-1},
    {id:"chill-festsaal",label:"Festsaal · Doppelflügeltür zur Chill Area",area:"chill",axis:"z",at:15.75,from:26.3,to:29.55,center:27.17,width:1.90,height:ceiling.festsaal,head:2.39,finish:"wood",flush:true,leaves:2,opens:1,sign:true},
    {id:"food-passage",label:"Drinks & Food · Tür zum Verbindungsgang",area:"food-chill",axis:"x",at:23.5,from:18,to:20.25,center:19.12,width:1.72,height:ceiling.side,finish:"wood",leaves:2,opens:1},
    {id:"chill-food",label:"Verbindungsgang · Tür zur Chill Area",area:"food-chill",axis:"x",at:26.3,from:18,to:20.25,center:19.12,width:1.72,height:ceiling.side,finish:"wood",leaves:2,opens:-1},
    {id:"exit-foyer",label:"Foyer · linke Doppeltür zum Ausgang",area:"exit",axis:"z",at:10,from:11,to:12.375,center:11.69,width:2.35,height:ceiling.foyer,finish:"glass",span:true,leaves:2,opens:1},
    {id:"exit-foyer-right",label:"Foyer · rechte Doppeltür zum Ausgang",area:"exit",axis:"z",at:10,from:12.375,to:13.75,center:13.06,width:2.35,height:ceiling.foyer,finish:"glass",span:true,leaves:2,opens:1},
    {id:"exit-outside",label:"Außentür am Ausgang",area:"exit",axis:"z",at:17,from:11,to:13.75,center:12.33,width:1.85,height:ceiling.side,finish:"glass",leaves:2,opens:1},
  ];
  const partitionPoint=({axis,at},along)=>axis==="x"?[at,along]:[along,at];

  const place=(id,name,x,z,symbol,tone,info,mapLabel=name)=>({id,name,mapLabel,x,z,symbol,tone,info});
  const baseStations = [
    place("entrance","Eingang & Ticket-Scan",1.20,16.80,"⌂","mint","Hier beginnt der Rundgang. Vom Glasfoyer geht es zur Tageskasse und an der Wendeltreppe vorbei in die Händlergänge."),
    place("tickets","Tageskasse",1.24,12.35,"▰","mint","Die Tageskasse liegt im Eingangsfoyer, kurz vor der Wendeltreppe."),
    place("coat","Garderobe",6.72,3.23,"◇","mint","Die Garderobe erkennst du am langen Tresen an der Foyerwand."),
    place("west","Händlergänge West",10.75,7.36,"✦","mint","Die ersten Händlerreihen beginnen im Foyer hinter der Wendeltreppe."),
    place("wc","WC",15.65,3.46,"•","mint","Die WCs liegen am Foyer zwischen Garderobe und Festsaal."),
    place("east","Händlergänge Ost",28.70,7.87,"▲","rose","Im Festsaal findest du weitere Händlerreihen und an der Stirnseite die Bühne."),
    place("trade","Trade Area",16.12,13.42,"⇄","mint","Zwei Reihen mit Tauschtischen und Stühlen. Dazwischen bleibt der breite Gang vom Foyer zum Restaurant frei."),
    place("food","Drinks & Food",20.45,19.72,"+","gold","Von der Trade Area gelangst du ins Restaurant. Rechts führt der Verbindungsgang zur Chill Area."),
    place("chill","Chill Area",27.86,17.63,"✶","gold","Die hölzerne Doppeltür gegenüber der Bühne führt zu weiteren Tauschtischen an der Glasfassade. Du erreichst sie auch vom Restaurant aus."),
    place("stage","Bühne",28.25,.78,"✧","gold","Die Aufgänge liegen links und rechts an den kurzen Seiten der Bühne. Beide Aufgänge sind im Rundgang begehbar. Der Bereich hinter den Ständen 17, 4, 5 und 3 bleibt gesperrt.","Bühne · Festsaal"),
    place("exit","Ausgang",12.36,15.78,"▰","rose","Der Ausgangsraum liegt neben der Trade Area. Vom Foyer kommst du durch die Glastür hinein."),
  ];

  const baseProps = [];
  const propCounts={};
  const tableDepth={booth:1.02,trade:1.08,ticket:.88,counter:.94,seat:.82};
  const smallObjectSize={column:.41,plant:.56,beanbag:1.02};
  function obstacle(kind,x,z,w,d,options={}){
    const depth=tableDepth[kind];
    if(depth){
      if(w>=d)d=Math.min(d,depth/metresPerUnit);
      else w=Math.min(w,depth/metresPerUnit);
    }
    const size=smallObjectSize[kind];
    if(size){
      w=Math.min(w,size/metresPerUnit);
      d=Math.min(d,size/metresPerUnit);
    }
    const number=(propCounts[kind]??0)+1;
    propCounts[kind]=number;
    baseProps.push({id:kind+"-"+number,kind,x,z,w,d,solid:true,...options});
  }
  // One physical tabletop per coloured rectangle in Daniel's marked stage plan.
  // Registration anchors are the entrance edge, Festsaal doors, and the hall/chill threshold.
  // Values: explicit table ID, tint, centre x/z, width/depth, optional stand group/label.
  // Stand je Tisch wie im Ausstellerplan der App (src/lib/event-floor-plan.ts, FLOOR_TABLES); ein Test vergleicht beide.
  const tablePlan = [
    [1,"rose",31.762,2.295,0.872,0.329,3,true],
    [2,"violet",23.327,2.312,0.872,0.329,17,false],
    [3,"violet",24.275,2.312,0.872,0.329,17,false],
    [4,"violet",25.222,2.312,0.872,0.329,17,true],
    [5,"violet",26.131,2.312,0.856,0.329,17,false],
    [6,"violet",27.023,2.312,0.84,0.329,17,false],
    [7,"rose",27.955,2.312,0.872,0.329,43,true],
    [8,"violet",28.903,2.312,0.872,0.329,5,false],
    [9,"violet",29.851,2.312,0.872,0.329,5,true],
    [10,"rose",30.806,2.312,0.888,0.329,3,false],
    [13,"rose",34.036,2.954,0.303,0.928,24,false],
    [14,"violet",10.023,2.954,0.914,0.323,7,true],
    [11,"rose",1.458,2.6,0.914,0.324,33,false],
    [12,"rose",2.452,2.6,0.914,0.324,33,false],
    [15,"rose",1.458,2.996,0.914,0.306,33,false],
    [16,"rose",18.703,3.08,0.914,0.306,11,false],
    [17,"rose",19.697,3.08,0.914,0.306,11,true],
    [18,"rose",11.414,3.105,0.914,0.323,18,false],
    [19,"rose",12.416,3.105,0.931,0.323,18,true],
    [20,"rose",13.419,3.105,0.914,0.323,18,false],
    [21,"rose",1.16,3.693,0.318,0.928,33,true],
    [22,"rose",34.036,3.962,0.303,0.928,24,true],
    [23,"violet",24.038,4.315,0.872,0.323,37,false],
    [24,"violet",24.985,4.315,0.872,0.323,37,false],
    [25,"violet",25.933,4.315,0.872,0.323,37,true],
    [26,"violet",26.881,4.315,0.872,0.323,37,false],
    [27,"violet",27.829,4.315,0.872,0.323,37,false],
    [28,"violet",28.784,4.315,0.888,0.323,37,false],
    [29,"rose",29.74,4.315,0.872,0.323,10,false],
    [30,"rose",30.688,4.315,0.872,0.323,10,true],
    [31,"rose",31.635,4.315,0.872,0.323,10,false],
    [32,"rose",1.16,4.71,0.318,0.945,33,false],
    [33,"rose",34.036,4.971,0.303,0.928,24,false],
    [34,"violet",23.753,5.021,0.303,0.928,37,false],
    [35,"rose",9.12,5.172,0.931,0.323,34,true],
    [36,"rose",10.122,5.172,0.914,0.323,34,false],
    [37,"violet",11.381,5.164,0.914,0.306,31,false],
    [38,"violet",12.375,5.164,0.914,0.306,31,false],
    [39,"violet",13.369,5.164,0.914,0.306,31,false],
    [40,"violet",14.371,5.164,0.931,0.306,31,true],
    [41,"violet",15.373,5.164,0.914,0.306,31,false],
    [42,"violet",16.367,5.164,0.914,0.306,31,false],
    [43,"violet",17.361,5.164,0.914,0.306,31,false],
    [44,"violet",18.355,5.164,0.914,0.306,31,false],
    [45,"violet",31.904,5.592,0.303,0.928,12,true],
    [46,"rose",1.16,5.727,0.318,0.928,33,false],
    [47,"rose",8.813,5.878,0.318,0.928,34,false],
    [48,"rose",3.918,5.668,0.931,0.306,19,true],
    [49,"rose",4.92,5.668,0.914,0.306,19,false],
    [50,"violet",34.036,5.979,0.303,0.928,8,true],
    [51,"rose",3.611,6.332,0.318,0.928,19,false],
    [52,"rose",5.591,6.382,0.302,0.928,19,false],
    [53,"rose",19.084,6.576,0.318,0.945,40,true],
    [54,"violet",24.022,6.315,0.872,0.323,21,false],
    [55,"violet",24.97,6.315,0.872,0.323,21,false],
    [56,"violet",25.917,6.315,0.872,0.323,21,true],
    [57,"violet",26.873,6.315,0.888,0.323,21,false],
    [58,"rose",27.829,6.315,0.872,0.323,27,false],
    [59,"rose",28.776,6.315,0.872,0.323,27,false],
    [60,"rose",29.724,6.315,0.872,0.323,27,true],
    [61,"rose",30.672,6.315,0.872,0.323,27,false],
    [62,"violet",31.62,6.315,0.872,0.323,12,false],
    [63,"rose",0.853,6.424,0.931,0.306,33,false],
    [64,"violet",34.036,6.971,0.303,0.928,8,false],
    [65,"rose",3.611,7.34,0.318,0.928,19,false],
    [66,"rose",5.599,7.408,0.318,0.928,19,false],
    [67,"rose",9.128,7.282,0.914,0.306,2,true],
    [68,"rose",10.122,7.282,0.914,0.306,2,false],
    [69,"violet",11.63,7.282,0.914,0.306,9,false],
    [70,"violet",12.64,7.282,0.914,0.306,9,true],
    [71,"violet",13.634,7.282,0.914,0.306,9,false],
    [72,"violet",15.108,7.282,0.914,0.306,9,false],
    [73,"violet",16.102,7.282,0.914,0.306,9,true],
    [74,"violet",17.096,7.282,0.914,0.306,9,false],
    [75,"rose",18.786,7.282,0.914,0.306,40,false],
    [76,"rose",28.097,8.586,0.303,0.865,25,false],
    [77,"rose",28.761,8.315,0.872,0.323,25,true],
    [78,"violet",29.708,8.315,0.872,0.323,14,true],
    [79,"violet",24.535,8.373,0.888,0.303,30,true],
    [80,"rose",25.491,8.373,0.872,0.303,30,false],
    [81,"rose",31.928,8.904,0.287,0.829,46,true],
    [82,"violet",30.001,8.965,0.287,0.828,14,false],
    [83,"violet",24.243,8.98,0.303,0.828,30,false],
    [84,"violet",26.146,9.01,0.287,0.828,42,true],
    [85,"rose",6.411,9.197,0.914,0.273,35,false],
    [86,"rose",7.405,9.197,0.914,0.273,35,false],
    [87,"rose",8.399,9.197,0.914,0.273,35,true],
    [88,"rose",9.393,9.197,0.914,0.273,35,false],
    [89,"rose",10.387,9.197,0.914,0.273,35,false],
    [90,"violet",28.097,9.505,0.303,0.828,29,true],
    [91,"cyan",17.014,9.385,0.914,0.288,47,true],
    [92,"cyan",17.974,9.385,0.914,0.288,47,false],
    [93,"rose",18.968,9.378,0.881,0.243,6,true],
    [94,"rose",19.962,9.378,0.881,0.243,6,false],
    [95,"rose",20.956,9.378,0.881,0.243,4,true],
    [96,"violet",31.928,9.782,0.287,0.783,45,true],
    [97,"rose",24.243,9.823,0.303,0.774,36,true],
    [98,"violet",26.146,9.877,0.287,0.761,42,false],
    [99,"violet",28.389,10.1,0.888,0.219,29,false],
    [100,"rose",29.345,10.1,0.872,0.219,13,true],
    [101,"rose",31.928,10.643,0.287,0.825,44,true],
    [102,"rose",26.154,10.745,0.303,0.861,15,true],
    [103,"violet",26.154,11.727,0.303,0.941,16,true],
    [104,"violet",28.097,12.264,0.303,0.958,32,false],
    [105,"violet",28.761,11.949,0.872,0.327,32,true],
    [106,"rose",29.708,11.949,0.872,0.327,38,true],
    [107,"rose",26.154,12.759,0.303,0.958,23,true],
    [108,"rose",31.936,13.159,0.303,0.941,20,true],
    [109,"rose",28.097,13.295,0.303,0.941,39,false],
    [110,"violet",30.001,13.688,0.287,0.941,41,false],
    [111,"violet",26.154,13.79,0.303,0.941,26,true],
    [112,"violet",31.936,14.182,0.303,0.941,22,false],
    [113,"rose",28.389,13.994,0.888,0.327,39,true],
    [114,"violet",29.345,13.994,0.872,0.327,41,true],
    [115,"rose",26.154,14.812,0.303,0.941,28,true],
    [116,"violet",31.936,15.205,0.303,0.941,22,true],
    [117,"violet",9.34,2.742,0.318,0.759,7,false],
    [118,"rose",32.27,8.047,0.303,0.88,46,false,40],
  ];
  for(const [id,tint,x,z,w,d,number,labelNumber,angle=0] of tablePlan){
    obstacle("booth",x,z,w,d,{id:"event-table-"+id,tint,number,labelNumber,tables:1,angle});
  }

  obstacle("ticket", 2.08, 12.7, .54, 1.36);
  obstacle("stairs", 3.98, 9.08, 2.3, 2.3, { solid: false });
  obstacle("glass", .08, 13.95, .12, 7.4, { solid: false, height: 2.45 });
  obstacle("glass", 2.42, 15.3, .15, 3.9, { solid: false });
  obstacle("regie",regie.x+regie.w/2,regie.z+regie.d/2,regie.w,regie.d,{id:"festsaal-regie",height:2.20});
  obstacle("sculpture", 4.64, 20.48, 1.48, 1.05, { id:"sculpture-2", outdoor:true });
  obstacle("plant", 6.1, 18.33, .58, .54);
  // Daniel's detailed furniture overlay of 25 December (not a new wall plan).
  // Convert the visible interior rectangle of each room independently so its
  // furniture aligns with the already verified doors and boundaries.
  function hospitalityPlan(id,left,top,right,bottom){
    const room=baseRegions.find(r=>r.id===id);
    const sx=room.w/(right-left),sz=room.d/(bottom-top);
    return (kind,px,pz,pw,pd,opts={})=>obstacle(kind,
      room.x+(px-left)*sx,room.z+(pz-top)*sz,pw*sx,pd*sz,{...opts,area:id});
  }
  const tradeFurniture=hospitalityPlan("trade",395,328,650,780);
  const chillFurniture=hospitalityPlan("chill",1336,713,1584,1043);
  function picnic(furniture,id,x,z,topSeats=true){
    // One grey rectangular table and three separate black chairs per occupied edge.
    furniture("trade",x,z,74,29,{id,tables:1});
    for(const side of (topSeats?[-1,1]:[1]))for(const [i,dx] of [-22,0,22].entries())
      furniture("trade-chair",x+dx,z+side*25,18,18,{id:id+"-chair-"+side+"-"+i,angle:side<0?0:180});
  }
  for(const [col,x] of [434,611].entries())for(let row=0;row<6;row++)
    picnic(tradeFurniture,"trade-"+(col+1)+"-"+(row+1),x,344+79*row,row!==0);
  // Four at the right-hand window front, plus one in the lower left. The
  // partially covered northern table receives the same six chairs as the others.
  for(let row=0;row<4;row++)picnic(chillFurniture,"chill-trade-"+(row+1),1543,757+81*row);
  picnic(chillFurniture,"chill-trade-5",1455,1000);
  // Restaurant: preserve the recorded dark/oak material palette and actual
  // counter structure. The supplied plan shows a low U-shaped workspace,
  // wall benches, individual dining tables/chairs and two round window tables.
  const foodFurniture=hospitalityPlan("food",395,880,1110,1205);
  const food=(kind,x,z,w,d,options={})=>foodFurniture(kind,x,z,w,d,{restaurant:true,...options});
  food("counter",670.5,962,149,32,{id:"counter-1"});
  food("cafe-return",770.5,962,51,32,{id:"restaurant-showcase"});
  food("cafe-counter-return",600,913,32,66,{id:"restaurant-counter-left"});
  food("cafe-backbar",714.5,891,121,20,{id:"restaurant-backbar"});
  food("cafe-counter-return",843,913,28,66,{id:"restaurant-counter-right"});
  function diningTable(id,x,z,w,d,round=false){food("cafe-table",x,z,w,d,{id,round});}
  function diningChair(id,x,z,angle=0){food("cafe-chair",x,z,18,18,{id,angle});}
  function bench(id,x,z,w,d,angle=0,double=false){food("cafe-bench",x,z,w,d,{id,angle,double});}
  // Straight banquettes and two small tables each, as seen against the north wall.
  for(const [zone,left] of [["west",407],["east",862]]){
    bench("restaurant-bench-"+zone,left+59,893,118,20);
    for(const [i,dx] of [27,91].entries()){
      const x=left+dx,z=921,id="restaurant-north-"+zone+"-"+(i+1);
      diningTable(id,x,z,53,35);
      for(const [j,offset] of [-13,13].entries())diningChair(id+"-chair-"+j,x+offset,946,180);
    }
  }
  // Two independent square tables on the west wall; opposite chairs.
  for(const [i,z] of [1001,1085].entries()){
    const id="restaurant-west-"+(i+1);
    diningTable(id,434,z,50,35);
    for(const side of [-1,1])for(const [j,dx] of [-12,12].entries())
      diningChair(id+"-chair-"+side+"-"+j,434+dx,z+side*28,side<0?0:180);
  }
  // Three long dining islands, with a north bench and two chairs on each side.
  for(const [i,x] of [529,652,752].entries()){
    const id="restaurant-middle-"+(i+1);
    bench(id+"-bench",x,1027,57,22);
    diningTable(id,x,1072,34,57);
    for(const side of [-1,1])for(const [j,dz] of [-15,15].entries())
      diningChair(id+"-chair-"+side+"-"+j,x+side*30,1072+dz,side<0?-90:90);
  }
  // Two back-to-back groups by the south wall; the narrow tables and the
  // backrest between them match the marked symbols instead of generic sofas.
  for(const [i,x] of [866,964].entries()){
    const id="restaurant-south-"+(i+1);
    bench(id+"-bench",x,1076,57,21,0,true);
    diningTable(id+"-north",x,1053,34,33);
    diningTable(id+"-south",x,1106,45,42);
    for(const side of [-1,1]){
      diningChair(id+"-north-"+side,x+side*31,1053,side<0?-90:90);
      for(const [j,dz] of [-11,11].entries())diningChair(id+"-south-"+side+"-"+j,x+side*34,1106+dz,side<0?-90:90);
    }
  }
  // East wall two small tables face inward; retain the restaurant/passage door.
  for(const [i,z] of [1048,1110].entries()){
    const id="restaurant-east-"+(i+1);
    diningTable(id,1073,z,42,38);
    for(const [j,dz] of [-11,11].entries())diningChair(id+"-chair-"+j,1041,z+dz,-90);
  }
  // Two round tables against the southern glazing (visible below the green overlay).
  for(const [i,x] of [454,591].entries()){
    const id="restaurant-window-"+(i+1);
    diningTable(id,x,1181,44,44,true);
    diningChair(id+"-chair-left",x-18,1155,-30);
    diningChair(id+"-chair-right",x+18,1155,30);
  }
  const spawn = { x: 2.15, z: 20.53 };
  const tones = { plaza: "#a79d88", entry: "#59696d", exit: "#546d74", hall: "#586269", trade: "#527e76", food: "#8a7b59", chill: "#9b6e61", festsaal: "#907252" };
  const surfaces={
    wood:{label:"Holz",color:"#9c6448"},
    darkWood:{label:"Dunkles Holz",color:"#985d43"},
    concrete:{label:"Sichtbeton",color:"#b7b7b1"},
    plaster:{label:"Putz",color:"#d9d4c7"},
    glass:{label:"Glas",color:"#d3e6ee"},
  };
  const bounds={x:40,z:27};
  const dimensions={x:35,z:22.65};
  const radius=.29/metresPerUnit;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const radians=angle=>(angle??0)*Math.PI/180;
  const rotate=(x,z,angle)=>[
    Math.cos(angle)*x-Math.sin(angle)*z,Math.sin(angle)*x+Math.cos(angle)*z,
  ];
  function objectPoint(object,dx,dz) {
    const [x,z]=rotate(dx,dz,radians(object.angle));
    return [object.x+x,object.z+z];
  }
  function objectOutline(object) {
    const {w,d}=object;
    return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([x,z])=>objectPoint(object,x,z));
  }
  const wallHeight=room=>room.tone==="festsaal"?ceiling.festsaal:
    room.tone==="hall"||room.tone==="entry"?ceiling.foyer:ceiling.side;
  const areaById=Object.fromEntries(baseRegions.map(room=>[room.id,room]));
  const edges=["left","right","top","bottom"];
  const edgeLabel={left:"links",right:"rechts",top:"oben",bottom:"unten"};

  function resolveWalls(regions,partitions,cloakroom,regionAt,wallChanges){
    const fitted=[...partitions,
      {axis:"x",at:entryCurve.x,from:entryCurve.z,to:entryCurve.z+entryCurve.d},
      {axis:"z",at:entryCurve.z,from:entryCurve.x,to:entryCurve.x+entryCurve.w},
      {axis:"z",at:cloakroom.z+cloakroom.d,from:cloakroom.x,to:cloakroom.x+cloakroom.w},
    ];
    const breaks=(axis,coord,span)=>[...new Set([
      ...regions.flatMap(r=>[r[coord],r[coord]+r[span]]),
      ...fitted.filter(w=>w.axis===axis).flatMap(w=>[w.from,w.to]),
    ])].sort((a,b)=>a-b);
    const xBreaks=breaks("z","x","w"),zBreaks=breaks("x","z","d");
    const walls=[];
    for(const room of regions){
      if(room.tone==="plaza")continue;
      const {x,z,w,d}=room,height=wallHeight(room);
      const sides=[
        ["x",x,z,z+d,-1],["x",x+w,z,z+d,1],
        ["z",z,x,x+w,-1],["z",z+d,x,x+w,1],
      ];
      for(const [index,[axis,at,from,to,outward]] of sides.entries()){
        const id=room.id+":"+edges[index];
        const label=(room.label??room.name)+" · Wand "+edgeLabel[edges[index]];
        const cuts=[from,...(axis==="x"?zBreaks:xBreaks).filter(v=>v>from&&v<to),to];
        for(let i=1;i<cuts.length;i++){
          const begin=cuts[i-1],end=cuts[i],mid=(begin+end)/2;
          if(end-begin<.0005||fitted.some(w=>w.axis===axis&&Math.abs(w.at-at)<.001&&mid>w.from&&mid<w.to))continue;
          const side=at+outward*.025;
          const adjacent=axis==="x"?regionAt(side,mid):regionAt(mid,side);
          const floor=adjacent?wallHeight(adjacent):0;
          if(adjacent?.tone==="plaza"||floor>=height)continue;
          const isStairSide=axis==="x"&&at===entryCurve.x&&begin>=entryCurve.z+entryCurve.d&&end<=11;
          const tall=room.tone==="festsaal";
          const chillGlazing=room.id==="chill"&&((axis==="x"&&outward>0)||(axis==="z"&&outward>0));
          // Restaurant and Trade Area: filmed black-framed exterior glazing
          // and burgundy accent walls. Only material changes: no new openings.
          const dining=room.id==="food";
          const trade=room.id==="trade";
          const sideGlazing=(dining&&axis==="z"&&outward>0)||(trade&&axis==="x"&&outward<0);
          const glazed=!adjacent&&(chillGlazing||sideGlazing||axis==="x"&&(tall&&at>=32.48||at===0&&room.tone==="entry"));
          const redWall=(dining&&axis==="x")||(trade&&axis==="x"&&outward>0);
          const material=glazed?"glass":(dining||trade||room.id==="trade-out")?"plaster":isStairSide?"concrete":tall?"darkWood":"wood";
          const restaurantFinish=sideGlazing&&glazed?{bistroGlazing:true}:redWall&&!glazed?{color:dining?"#8b2839":"#b44252"}:
            (dining||trade||room.id==="trade-out")&&!glazed?{color:"#e6e3df"}:{};
          walls.push({id,label,axis,at,from:begin,to:end,floor,height,tall,material,...restaurantFinish,...wallChanges[id]});
        }
      }
    }
    return walls;
  }

  function makeLayout(changes={}){
    const rooms=changes.areas??{}, moved=changes.objects??{}, wallChanges=changes.walls??{}, doors=changes.doors??{};
    const regions=baseRegions.map(room=>({...room,...rooms[room.id]}));
    const layoutAreas=Object.fromEntries(regions.map(room=>[room.id,room]));
    const props=baseProps.map(prop=>({...prop,...moved[prop.id]})).sort((a,b)=>a.x*10+a.z*15-b.x*10-b.z*15);
    const counter={...coatCounter,...moved[coatCounter.id]};
    const cloakroom={...cloakroomBase,counter};
    const stage={...stageBase,...moved.stage};
    const stageDeck={x:stage.x-stage.w/2,z:stage.z-stage.d/2,w:stage.w,d:stage.d,h:stage.h,angle:stage.angle};
    const stations=baseStations.map(station=>{
      if(station.id!=="stage")return station;
      const [x,z]=objectPoint(stage,station.x-stageBase.x,station.z-stageBase.z);
      return {...station,x,z};
    });
    const partitions=basePartitions.map(door=>{
      const {axis,area}=door;
      const along=axis==="x"?"z":"x",length=axis==="x"?"d":"w",cross=axis==="x"?"w":"d";
      const base=areaById[area],room=layoutAreas[area];
      const at=room[axis]+(door.at-base[axis])*room[cross]/base[cross];
      const fitAlong=value=>room[along]+(value-base[along])*room[length]/base[length];
      const from=door.span?fitAlong(door.from):room[along];
      const to=door.span?fitAlong(door.to):from+room[length];
      const margin=Math.min(.06,(to-from)/5);
      const width=Math.min(doors[door.id]?.width??door.width,(to-from-margin*2)*metresPerUnit);
      const half=width/(2*metresPerUnit);
      const offset=doors[door.id]?.offset;
      const requested=offset===undefined?
        from+(door.center-door.from)*room[length]/base[length]:from+offset/metresPerUnit;
      const center=Math.max(from+margin+half,Math.min(to-margin-half,requested));
      const left=center-half,right=center+half;
      const depth=.17/metresPerUnit;
      const swingLength=door.leaves?(right-left)/door.leaves*.94:0;
      const leafWidth=.048/metresPerUnit;
      // Geöffnete Messetüren liegen flach an der Wand (wie echte Feststellanlagen), statt 90° als
      // Stolper- und Hängenbleib-Falle in die Laufwege zu ragen.
      const leaves=door.closed||!door.leaves?[]:(door.leaves===1?[left]:[left,right]).map((hinge,i)=>{
        const wallSpace=i===0?Math.max(0,left-from):Math.max(0,to-right);
        const span=Math.min(swingLength,Math.max(leafWidth*2,wallSpace-.02));
        const along=i===0?hinge-span/2:hinge+span/2;
        const outward=at+door.opens*(depth/2+leafWidth/2);
        return axis==="x"?{x:outward,z:along,w:leafWidth,d:span}:{x:along,z:outward,w:span,d:leafWidth};
      });
      return {...door,at,from,to,center,width,left,right,depth,leaves,
        sides:[[from,left],[right,to]],material:door.finish==="glass"?"glass":"darkWood",...wallChanges[door.id]};
    });
    const extent={
      x:Math.max(dimensions.x,...regions.map(r=>r.x+r.w)),
      z:Math.max(dimensions.z,...regions.map(r=>r.z+r.d)),
    };
    const staffBlockers=dealerZones.map(z=>({...z,x:z.x+z.w/2,z:z.z+z.d/2,kind:"restricted"}));
    const stageNav=stageTerrain(stage,stageDeck);
    const geometry=[counter,...props.filter(prop=>prop.solid)];
    const navigation=makeNavigation(regions,partitions,[...geometry,...staffBlockers],extent,stageNav);
    const dealerNavigation=makeNavigation(regions,partitions,geometry,extent,stageNav,true);
    const walls=resolveWalls(regions,partitions,cloakroom,navigation.regionAt,wallChanges);
    const distSeg=(px,pz,ax,az,bx,bz)=>{
      const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz;
      const t=l2?Math.max(0,Math.min(1,((px-ax)*dx+(pz-az)*dz)/l2)):0;
      return Math.hypot(px-(ax+t*dx),pz-(az+t*dz));
    };
    const wallClearance=(px,pz)=>{
      let best=Infinity;
      for(const w of walls){
        const d=w.axis==="x"?distSeg(px,pz,w.at,w.from,w.at,w.to):distSeg(px,pz,w.from,w.at,w.to,w.at);
        if(d<best)best=d;
      }
      for(const p of partitions){
        for(const [a,b] of p.closed?[[p.from,p.to]]:p.sides){
          const d=p.axis==="x"?distSeg(px,pz,p.at,a,p.at,b):distSeg(px,pz,a,p.at,b,p.at);
          if(d<best)best=d;
        }
      }
      return best;
    };
    const propClearance=(px,pz)=>{
      let best=Infinity;
      for(const o of geometry){
        const rad=radians(o.angle),c=Math.cos(rad),s=Math.sin(rad);
        const lx=(px-o.x)*c+(pz-o.z)*s,lz=(pz-o.z)*c-(px-o.x)*s;
        const d=Math.hypot(Math.max(Math.abs(lx)-o.w/2,0),Math.max(Math.abs(lz)-o.d/2,0));
        if(d<best)best=d;
      }
      return best;
    };
    const dealerSpots={};
    const standLabel=n=>globalThis.StandNr?globalThis.StandNr.label(n):n;
    // Echte Händlerstände: ein Punkt je Standnummer auf der Besucherseite, bevorzugt am Tisch mit dem Nummernschild.
    const booths=props.filter(p=>p.kind==="booth"&&p.number!=null);
    for(const number of [...new Set(booths.map(p=>p.number))].sort((a,b)=>standLabel(a)-standLabel(b))){
      const tables=booths.filter(p=>p.number===number);
      const approachFor=table=>{
        const alongX=table.w<table.d;
        const depth=alongX?table.w:table.d;
        return [1,-1].map(side=>{
          const [x,z]=objectPoint(table,alongX?side*(depth/2+.63):0,alongX?0:side*(depth/2+.63));
          const [bx,bz]=objectPoint(table,alongX?-side*(depth/2+.37):0,alongX?0:-side*(depth/2+.37));
          return {x,z,bx,bz,free:!restrictedAt(x,z)&&navigation.canStand(x,z),staff:!!restrictedAt(bx,bz),table};
        }).filter(side=>side.free).sort((a,b)=>Number(b.staff)-Number(a.staff))[0];
      };
      const spot=[...tables.filter(p=>p.labelNumber),...tables.filter(p=>!p.labelNumber)].map(approachFor).find(Boolean);
      if(!spot)continue;
      const {table}=spot, alongX=table.w<table.d;
      const back=Math.sign(alongX?spot.bx-table.x:spot.bz-table.z);
      const depth=alongX?table.w:table.d, length=alongX?table.d:table.w;
      const behind=[];
      for(const depthExtra of [.37,.30,.24,.19,.14,.09,.47,.57]){
        for(const lateral of [0,-.25,.25,-.50,.50,-.67,.67,-.82,.82]){
          const d=back*(depth/2+depthExtra),t=lateral*length;
          const [x,z]=objectPoint(table,alongX?d:t,alongX?t:d);
          if(dealerNavigation.canStand(x,z)){
            const wGap=wallClearance(x,z),pGap=propClearance(x,z);
            // Wand-Stände mittig zwischen Tisch und Rückwand platzieren, damit Figuren nicht in Wände ragen.
            const score=Math.min(wGap,.44)+Math.min(pGap,.28)*.75-Math.abs(lateral)*.14-Math.abs(depthExtra-.37)*.09;
            behind.push({x,z,score,restricted:!!restrictedAt(x,z)});
          }
        }
      }
      const pool=behind.filter(p=>p.restricted);
      const ranked=(pool.length?pool:behind).sort((a,b)=>b.score-a.score);
      const footing=ranked[0]?{x:ranked[0].x,z:ranked[0].z}:{x:spot.x,z:spot.z};
      dealerSpots[number]={...footing,heading:Math.atan2(table.x-footing.x,footing.z-table.z)};
      if(behind.length)dealerSpots[number].heading=Math.atan2(spot.x-footing.x,footing.z-spot.z);
      stations.push({id:"stand-"+number,name:"Stand "+standLabel(number),mapLabel:"Stand "+standLabel(number),symbol:String(standLabel(number)),tone:"mint",info:"",
        x:spot.x,z:spot.z,stand:{number,tables:tables.length,sign:{x:spot.table.x,z:spot.table.z},signs:tables.map(t=>{const a=approachFor(t);return {x:t.x,z:t.z,id:t.id,approach:a?{x:a.x,z:a.z}:null};})}});
    }
    return {regions,props,stations,stageDeck,stage,cloakroom,partitions,extent,walls,dealerZones,restrictedAt,dealerNavigation,dealerSpots,wallClearance,
      entryCurve:{...entryCurve,material:"concrete",...wallChanges["entry-curve"]},...navigation};
  }

  function stageTerrain(stage,deck){
    const steps=stageSteps(deck);
    const t=radians(stage.angle),c=Math.cos(t),s=Math.sin(t);
    const worldToLocal=(x,z)=>[stage.x+(x-stage.x)*c+(z-stage.z)*s,
      stage.z-(x-stage.x)*s+(z-stage.z)*c];
    const inside=(x,z,o)=>x>=o.x-1e-7&&x<=o.x+o.w+1e-7&&z>=o.z-1e-7&&z<=o.z+o.d+1e-7;
    const elevation=(x,z)=>{
      const [u,v]=worldToLocal(x,z);
      if(inside(u,v,deck))return deck.h;
      return steps.find(step=>inside(u,v,step))?.h??0;
    };
    const fixtures=[
      {x:deck.x,z:deck.z,w:deck.w,d:.105},
      {x:stage.x-.20,z:deck.z+.07,w:.40,d:.36},
    ];
    const permits=(x,z)=>{
      if(elevation(x,z)!==deck.h)return true;
      const [u,v]=worldToLocal(x,z);
      return !fixtures.some(o=>inside(u,v,o));
    };
    const reach=stage.w/2+stage.d/2+1.15;
    return {elevation,permits,near:(x,z)=>Math.abs(x-stage.x)<reach&&Math.abs(z-stage.z)<reach};
  }

  function makeNavigation(regions,partitions,objects,extent,terrain,staff=false){
    const wallBlocks=partitions.flatMap(partition=>{
      const {from,to,closed,axis,depth}=partition;
      return (closed?[[from,to]]:partition.sides).map(([start,end])=>{
        const [x,z]=partitionPoint(partition,(start+end)/2);
        return axis==="x"?{x,z,w:depth,d:end-start,kind:"wall"}:{x,z,w:end-start,d:depth,kind:"wall"};
      });
    });
    const leafBlocks=partitions.flatMap(p=>p.leaves.map(leaf=>({...leaf,kind:"leaf"})));
    const propRadius=.25/metresPerUnit;
    const leafRadius=.16/metresPerUnit;
    const blockers=[...wallBlocks,...leafBlocks,...objects].map(object=>{
      const {x,z,w,d}=object;
      const t=radians(object.angle);
      const c=Math.cos(t),s=Math.sin(t);
      const r=object.kind==="leaf"?leafRadius:object.kind==="wall"||object.kind==="restricted"?radius:propRadius;
      const hw=w/2,hd=d/2,halfW=hw+r,halfD=hd+r;
      const rx=Math.abs(c)*halfW+Math.abs(s)*halfD,rz=Math.abs(s)*halfW+Math.abs(c)*halfD;
      return {x,z,c,s,hw,hd,r,r2:r*r,halfW,halfD,left:x-rx,right:x+rx,top:z-rz,bottom:z+rz};
    });
    // The full-scale furniture plan adds many independent chair footprints.
    // Index their expanded bounds in static cells: exact collision geometry
    // stays the same, but movement and the route grid no longer scan every chair.
    const bucketSize=1.5, buckets=new Map(), empty=[];
    const key=(x,z)=>x+":"+z;
    const cell=n=>Math.floor(n/bucketSize);
    const bucket=(x,z)=>buckets.get(key(x,z))??empty;
    for(const rect of blockers)for(let z=cell(rect.top);z<=cell(rect.bottom);z++)
      for(let x=cell(rect.left);x<=cell(rect.right);x++){
        const k=key(x,z),list=buckets.get(k);
        if(list)list.push(rect);else buckets.set(k,[rect]);
      }
    function anyInBounds(left,top,right,bottom,test){
      const x0=cell(left),x1=cell(right),z0=cell(top),z1=cell(bottom);
      if((x1-x0+1)*(z1-z0+1)>64)return blockers.some(test);
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)if(bucket(x,z).some(test))return true;
      return false;
    }
    function regionAt(x, z) {
      const rect=regions.find(r=>x>=r.x&&x<=r.x+r.w&&z>=r.z&&z<=r.z+r.d);
      if(rect)return rect;
      const u=(x-entryCurve.x)/entryCurve.w,v=(z-entryCurve.z)/entryCurve.d;
      if(u>=0&&u<=1&&v>=0&&v<=1&&(1-u)**2+(1-v)**2>=1)return entryCurve;
    }
    function hasFloor(x,z) {
      return regionAt(x-radius,z)&&regionAt(x+radius,z)&&regionAt(x,z-radius)&&regionAt(x,z+radius);
    }
    function canStand(x, z) {
      return !!hasFloor(x,z)&&terrain.permits(x,z)&&!bucket(cell(x),cell(z)).some(p=>{
        if(x<=p.left||x>=p.right||z<=p.top||z>=p.bottom)return false;
        const dx=x-p.x,dz=z-p.z;
        // Echte Kreis-gegen-Rechteck-Kollision: abgerundete Tisch- und Tür-Ecken statt scharfkantiger Boxen.
        const ux=Math.abs(dx*p.c+dz*p.s)-p.hw;
        const vz=Math.abs(dz*p.c-dx*p.s)-p.hd;
        if(ux<=0&&vz<=0)return true;
        if(ux>0&&vz>0)return ux*ux+vz*vz<p.r2;
        return (ux>0?ux:vz)<p.r;
      });
    }
    function stepAllowed(ax,az,bx,bz){
      if(!canStand(bx,bz))return false;
      if(!terrain.near(ax,az)&&!terrain.near(bx,bz))return true;
      const a=terrain.elevation(ax,az), b=terrain.elevation(bx,bz);
      return Math.abs(a-b)<=.205;
    }
    const funnelOffsets=[.06,.12,.18,.25,.33,.40];
    const funnelAngles=[.52,.88,1.18,1.42];
    const slideAngles=[.28,.56,.84,1.12,1.34];
    function movePoint(position,dx,dz) {
      let {x,z}=position;
      const total=Math.hypot(dx,dz);
      if(total<1e-9)return {x,z};
      // Substeps prevent crossing thin leaves and dealer boundaries during fast or diagonal movement.
      const steps=Math.max(1,Math.ceil(total/.036));
      const sx=dx/steps,sz=dz/steps,stepLen=total/steps;
      const ux=sx/stepLen,uz=sz/stepLen;
      const px=-uz,pz=ux;
      for(let i=0;i<steps;i++){
        if(stepAllowed(x,z,x+sx,z+sz)){x+=sx;z+=sz;continue;}
        // 1. Klassisches Achsen-Gleiten, wenn bereits schräg gegen eine gerade Wand gelaufen wird.
        let moved=0;
        const ox=x,oz=z;
        if(Math.abs(sx)>=Math.abs(sz)){
          if(Math.abs(sx)>1e-7&&stepAllowed(x,z,x+sx,z))x+=sx;
          if(Math.abs(sz)>1e-7&&stepAllowed(x,z,x,z+sz))z+=sz;
        }else{
          if(Math.abs(sz)>1e-7&&stepAllowed(x,z,x,z+sz))z+=sz;
          if(Math.abs(sx)>1e-7&&stepAllowed(x,z,x+sx,z))x+=sx;
        }
        moved=Math.hypot(x-ox,z-oz);
        if(moved>=stepLen*.32)continue;
        x=ox;z=oz;
        // 2. Tür- & Tischkanten-Trichter: Ist knapp links/rechts neben der Schulter der Weg durch die Tür
        //    oder um die Tischkante frei, gleitet die Figur weich in die Öffnung hinein.
        const probeSide=(sign,off)=>{
          const lx=x+px*sign*off,lz=z+pz*sign*off;
          if(!canStand(x+px*sign*off*.5,z+pz*sign*off*.5)||!canStand(lx,lz))return false;
          return stepAllowed(lx,lz,lx+ux*.16,lz+uz*.16)&&stepAllowed(lx+ux*.16,lz+uz*.16,lx+ux*.32,lz+uz*.32);
        };
        let bestSide=0;
        for(const off of funnelOffsets){
          const leftClear=probeSide(1,off);
          const rightClear=probeSide(-1,off);
          if(leftClear!==rightClear){bestSide=leftClear?1:-1;break;}
          if(leftClear&&rightClear){bestSide=1;break;}
        }
        let slid=false;
        if(bestSide){
          for(const ang of funnelAngles){
            const ca=Math.cos(ang),sa=Math.sin(ang)*bestSide;
            const nx=x+(ux*ca+px*sa)*stepLen*.92,nz=z+(uz*ca+pz*sa)*stepLen*.92;
            if(stepAllowed(x,z,nx,nz)){x=nx;z=nz;slid=true;break;}
          }
          if(!slid){
            const nx=x+px*bestSide*stepLen*.82,nz=z+pz*bestSide*stepLen*.82;
            if(stepAllowed(x,z,nx,nz)){x=nx;z=nz;slid=true;}
          }
        }
        if(slid)continue;
        // 3. Tangentiales Gleiten an gedrehten Tischen, Bühnenkanten und gebogenen Wänden.
        for(const ang of slideAngles){
          const ca=Math.cos(ang),sa=Math.sin(ang);
          const lx=x+(ux*ca+px*sa)*stepLen,lz=z+(uz*ca+pz*sa)*stepLen;
          const rx=x+(ux*ca-px*sa)*stepLen,rz=z+(uz*ca-pz*sa)*stepLen;
          const lOk=stepAllowed(x,z,lx,lz),rOk=stepAllowed(x,z,rx,rz);
          if(lOk&&!rOk){x=lx;z=lz;break;}
          if(rOk&&!lOk){x=rx;z=rz;break;}
          if(lOk&&rOk){
            // Bei schrägem Anlaufen bevorzugte Seite stabil wählen
            const pickLeft=Math.abs(lx-ox)+Math.abs(lz-oz)>=Math.abs(rx-ox)+Math.abs(rz-oz);
            x=pickLeft?lx:rx;z=pickLeft?lz:rz;break;
          }
        }
      }
      return {x,z};
    }

    function crossesWall(a,b) {
      return partitions.some(({axis,at,from,to,left,right,material})=>{
        if(material==="glass")return false;
        const direction=(at-a[axis])/(b[axis]-a[axis]);
        if(!(direction>0&&direction<1))return false;
        const along=axis==="x"?"z":"x";
        const crossing=a[along]+direction*(b[along]-a[along]);
        return crossing>=from&&crossing<=to&&(crossing<left||crossing>right);
      });
    }
    function clearLine(a, b) {
      const dx=b.x-a.x,dz=b.z-a.z;
      const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x);
      const top=Math.min(a.z,b.z),bottom=Math.max(a.z,b.z);
      const hitsBlocker=anyInBounds(left,top,right,bottom,rect=>{
        if(right<=rect.left||left>=rect.right||bottom<=rect.top||top>=rect.bottom)return false;
        const {x,z,c,s,halfW,halfD}=rect;
        const localX=(a.x-x)*c+(a.z-z)*s,localZ=(a.z-z)*c-(a.x-x)*s;
        const vx=dx*c+dz*s,vz=dz*c-dx*s;
        if(!vx&&Math.abs(localX)>=halfW||!vz&&Math.abs(localZ)>=halfD)return false;
        const startX=vx?((vx>0?-halfW:halfW)-localX)/vx:-Infinity;
        const endX=vx?((vx>0?halfW:-halfW)-localX)/vx:Infinity;
        const startZ=vz?((vz>0?-halfD:halfD)-localZ)/vz:-Infinity;
        const endZ=vz?((vz>0?halfD:-halfD)-localZ)/vz:Infinity;
        return Math.max(startX,startZ,0)<Math.min(endX,endZ,1);
      });
      if(hitsBlocker)return false;
      const length=Math.hypot(dx,dz);
      const nearStage=terrain.near((a.x+b.x)/2,(a.z+b.z)/2)||terrain.near(a.x,a.z)||terrain.near(b.x,b.z)||length>2;
      const steps=Math.max(1,Math.ceil(length/(nearStage?.041:.10)));
      let prevHeight=terrain.elevation(a.x,a.z);
      for (let i=1; i<=steps; i++) {
        const x=a.x+dx*i/steps,z=a.z+dz*i/steps;
        if(!hasFloor(x,z))return false;
        if(nearStage&&terrain.near(x,z)){
          const h=terrain.elevation(x,z);
          if(!terrain.permits(x,z)||Math.abs(h-prevHeight)>.205)return false;
          prevHeight=h;
        }
      }
      return true;
    }

    // The grid needs a point in the clearance left by a 1 m door and the player's radius.
    const step = .39/metresPerUnit;
    const cols = Math.ceil(extent.x / step);
    const rows = Math.ceil(extent.z / step);
    let grid;
    function prepareGrid(){
      if(grid)return;
      grid=Array.from({ length: cols * rows }, (_, i) => {
        const cx = i % cols;
        const cz = Math.floor(i / cols);
        const x = (cx + .5) * step;
        const z = (cz + .5) * step;
        return canStand(x, z) ? { i, cx, cz, x, z, next: [] } : null;
      });
      const directions = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      for(const point of grid){
        if(!point)continue;
        for(const [dx,dz] of directions){
          const col=point.cx+dx,row=point.cz+dz;
          if(col<0||col>=cols||row<0||row>=rows)continue;
          const next=grid[row*cols+col];
          if(next&&clearLine(point,next))point.next.push(next);
        }
      }
    }

    function nearest(point, maxDistance, requireLine = false) {
      prepareGrid();
      let candidate = null;
      let limit = maxDistance;
      const cx = Math.floor(point.x / step);
      const cz = Math.floor(point.z / step);
      const search = Math.ceil(maxDistance / step);
      for (let z=Math.max(0,cz-search); z<=Math.min(rows-1,cz+search); z++) {
        for (let x=Math.max(0,cx-search); x<=Math.min(cols-1,cx+search); x++) {
          const node = grid[z*cols+x];
          if (!node) continue;
          const span = distance(point,node);
          if (span < limit && (!requireLine || clearLine(point,node))) {
            candidate = node;
            limit = span;
          }
        }
      }
      return candidate;
    }

    function route(from, target, snap = 1.18) {
      if(!staff&&restrictedAt(target.x,target.z))return [];
      if (clearLine(from,target)) return [target];
      const start = nearest(from, .96, true);
      const end = nearest(target,snap);
      if (!start || !end) return [];
      const open = new Set([start]);
      const scores = new Float32Array(grid.length).fill(Infinity);
      const parent = new Int32Array(grid.length).fill(-1);
      scores[start.i] = 0;
      while (open.size) {
        let best = null;
        let rank = Infinity;
        for (const node of open) {
          const estimate = scores[node.i] + distance(node,end);
          if (estimate < rank) {
            rank = estimate;
            best = node;
          }
        }
        if (best === end) break;
        open.delete(best);
        for (const next of best.next) {
          const cost = scores[best.i] + distance(best,next);
          if (cost + .00001 >= scores[next.i]) continue;
          scores[next.i] = cost;
          parent[next.i] = best.i;
          open.add(next);
        }
      }
      if (!Number.isFinite(scores[end.i])) return [];
      const path = [];
      for (let i=end.i; i!==-1; i=parent[i]) path.push(grid[i]);
      path.reverse();
      if (canStand(target.x,target.z) && clearLine(end,target)) path.push(target);
      const shortened = [];
      let last = from;
      for (let i=0; i<path.length;) {
        let j = i;
        while (j+1 < path.length && clearLine(last,path[j+1])) j++;
        shortened.push(path[j]);
        last = path[j];
        i = j+1;
      }
      return shortened;
    }

    function closestFooting(position) {
      const point=nearest(position,.85);
      return point?{x:point.x,z:point.z}:null;
    }

    return {regionAt,canStand,closestFooting,crossesWall,clearLine,movePoint,route,surfaceHeight:terrain.elevation};
  }

  return {...makeLayout(),makeLayout,objectPoint,objectOutline,partitionPoint,wallHeight,stageSteps,
    bounds,spawn,tones,surfaces,metresPerUnit,ceiling,distance};
})();
