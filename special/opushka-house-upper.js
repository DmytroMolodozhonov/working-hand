// Furniture and walkable upper floor for the larger spell-built homes.
export function furnishPlayerHouse(town,home,w,d,level) {
    const add=(...args)=>town.piece(home,...args);
    const bed=(x,y,z)=>{
        const first=town.parts.length;
        add('beam',x,y+.2,z,.92,.28,1.85);
        add('wood',x,y+.48,z-.84,.98,.72,.12);
        add('linen',x,y+.41,z,.85,.16,1.68,{solid:false});
        const blanket=add('quilt',x,y+.502,z+.24,.88,.06,1.17,{solid:false});
        add('linen',x,y+.53,z-.56,.62,.14,.38,{solid:false});
        town.registerBed(home,town.localPoint(home,x+.78,y,z+.42),town.localPoint(home,x,y+.52,z+.68),
            town.parts.slice(first),blanket);
    };
    if(level>=2)bed(-w+.66,0,.2);
    if(level>=4){
        const x=w-1.12,z=-d+.58;
        add('ashlar',x,.39,z,1.55,.65,.9);
        for(const side of [-1,1])add('ashlar',x+side*.64,1.05,z,.29,1.47,.83);
        add('ashlar',x,1.87,z,1.54,.22,.89);
        add('stone',x,2.05,z,.86,.29,.72);
        add('dark',x,.72,z-.20,.98,.075,.51,{solid:false});
    }
    if(level<3)return;
    const upstairs=2.55,stairX=.04,stairWide=.63,run=Math.min(3,d*1.14);
    const front=run*.5,back=-front,steps=11,railY=upstairs+.5;
    for(let i=0;i<steps;i++){
        const top=upstairs*(i+1)/steps,z=front-(i+.5)*run/steps;
        add('floor',stairX,top*.5,z,stairWide*2+.012,top,run/steps+.012,
            {solid:false});
    }
    const deck=(loX,hiX,loZ,hiZ)=>{
        if(hiX-loX<.13||hiZ-loZ<.13)return;
        const count=Math.ceil((hiX-loX)/1.55);
        for(let j=0;j<count;j++){
            const width=(hiX-loX)/count,x=loX+(j+.5)*width;
            add(level>=5?'beam':'floor',x,upstairs-.11,(loZ+hiZ)/2,width+.012,.22,hiZ-loZ,
                {solid:false});
        }
    };
    const lo=stairX-stairWide,hi=stairX+stairWide;
    deck(-w,lo,-d,d);deck(hi,w,-d,d);deck(lo,hi,-d,back);deck(lo,hi,front,d);
    for(const side of [-1,1]){
        const x=stairX+side*(stairWide+.06);
        add('beam',x,railY,0,.10,.09,run+.36);
        for(const z of [back+.19,0,front-.15])add('beam',x,upstairs+.22,z,.10,.55,.10);
    }
    add('beam',stairX,railY,front,stairWide*2+.14,.09,.10);
    bed(-w+.67,upstairs,-d+1.18);
    if(level>=4)bed(-w+.67,upstairs,.73);
    if(level>=5)bed(w-.76,upstairs,-d+1.10);
    add('beam',w-.92,upstairs+.63,d-1.06,1.04,.12,.87);
    for(const u of [-1,1])for(const v of [-1,1])add('beam',w-.92+u*.38,upstairs+.29,d-1.06+v*.32,.09,.58,.09,{solid:false});
    const balZ=d+.63,balW=Math.min(1.4,w*.43);
    deck(-balW,balW,d,d+1.26);
    add('beam',0,railY,d+1.21,balW*2+.09,.10,.115);
    for(const x of [-balW,-balW*.5,0,balW*.5,balW])add('beam',x,upstairs+.25,d+1.21,.089,.58,.08);
    for(const side of [-1,1])add('beam',side*balW,railY,balZ,.09,.10,1.19);
}
