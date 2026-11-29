import { Box3, BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Ray, Vector3 } from 'three';
import { BASE_COLORS, BLOCK } from '../src/world/Terrain.js';
import { BREAKTHROUGH, breakthroughHint, breakthroughPlan } from '../src/game/Breakthrough.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { cardilonDelay, incomingBomb, knowsCardilon } from '../src/game/CardilonRules.js';

const COLORS={
    [BLOCK.GRASS]:0x586146,[BLOCK.DIRT]:0x594535,[BLOCK.STONE]:0x797572,
    [BLOCK.SAND]:0xb3a07e,[BLOCK.SNOW]:0xcad0cb,
};
const HALF=.5;
const cellKey=(x,y,z)=>x+':'+y+':'+z;
const validCell=c=>Number.isSafeInteger(c?.x)&&Number.isSafeInteger(c.z)&&
    Math.abs(c.x)<=620&&Math.abs(c.z)<=620&&Number.isFinite(c.y)&&Math.abs(c.y)<400;

// Keep the original profile and timing while seating each column on the continuous terrain.
export function breakthroughColumns(origin, direction, max, world) {
    const center=origin.clone().addScaledVector(direction,4);
    center.x=Math.round(center.x);
    center.z=Math.round(center.z);
    const samples=new Map();
    const sample=(x,z)=>{
        const key=x+','+z;
        if(!samples.has(key)){
            const y=world.floor(x,z,origin.y);
            samples.set(key,{y,layer:Math.floor(y),material:world.material(x,y,z)});
        }
        return samples.get(key);
    };
    center.y=sample(center.x,center.z).y;
    if(!Number.isFinite(center.y))return {why:'none'};
    const get=(x,layer,z)=>{
        const ground=sample(x,z);
        if(!Number.isFinite(ground.y))return BLOCK.STONE;
        if(layer<=ground.layer){
            if(world.wet(x,ground.y,z))return BLOCK.WATER;
            return ground.material;
        }
        const base=ground.y+layer-ground.layer-1;
        return world.blocked(x,base+.1,z)||world.blocked(x,base+.9,z)?BLOCK.STONE:BLOCK.AIR;
    };
    const seed=(center.x*73856093)^(center.z*19349663)^Math.round(direction.x*100)*83492791;
    const plan=breakthroughPlan(get,(x,z)=>sample(x,z).layer,
        {x:center.x,L:Math.floor(center.y),z:center.z},direction,seed,null,max);
    if(!plan.cells)return plan;
    return {center,cells:plan.cells.map(([x,,z,material,at,,index])=>({
        x,z,y:sample(x,z).y+index,material,at,column:x+','+z,index,
    }))};
}

export function breakthroughStance(left,right) {
    const low=hand=>hand.y<1.1&&hand.y>.15&&hand.z>.34;
    const high=hand=>hand.y>1.2;
    if(low(left)&&low(right))return 'low';
    if(high(left)&&high(right))return 'high';
    return null;
}

export const breakthroughForward=yaw=>new Vector3(-Math.sin(yaw),0,-Math.cos(yaw));

export class OpushkaBreakthrough {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.cells=new Map();
        this.bins=new Map();
        this.jobs=[];
        this.requests=new Map();
        this.clock=0;
        this.last=-Infinity;
        this.scene=this.api.scene;
        this.geometry=new BoxGeometry(1,1,1,3,3,3);
        const points=this.geometry.attributes.position;
        const vertex=new Vector3();
        for(let i=0;i<points.count;i++){
            vertex.fromBufferAttribute(points,i);
            vertex.lerp(vertex.clone().normalize().multiplyScalar(.65),.175);
            points.setXYZ(i,vertex.x,vertex.y,vertex.z);
        }
        this.geometry.computeVertexNormals();
        this.material=new MeshStandardMaterial({roughness:1});
        this.material.onBeforeCompile=shader=>{
            shader.vertexShader=shader.vertexShader.replace('#include <common>',
                '#include <common>\nvarying vec3 wallPoint;').replace('#include <begin_vertex>',
                '#include <begin_vertex>\nwallPoint=(instanceMatrix*vec4(position,1.0)).xyz;');
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
                '#include <common>\nvarying vec3 wallPoint;').replace('#include <color_fragment>',
                `#include <color_fragment>
                float layers=sin(wallPoint.y*28.0+sin(wallPoint.x*5.0+wallPoint.z*7.0)*1.2);
                float grain=sin(dot(wallPoint,vec3(193.7,83.2,121.9)))*sin(wallPoint.z*127.5-wallPoint.x*132.9);
                diffuseColor.rgb*=0.93+layers*0.035+grain*0.055;`);
        };
        this.rendered=[];
        this.batch();
    }

    batch() {
        const mesh=new InstancedMesh(this.geometry,this.material,Math.max(256,2*this.cells.size));
        mesh.count=0;
        mesh.frustumCulled=false;
        mesh.castShadow=mesh.receiveShadow=true;
        this.scene.add(mesh);
        if(this.mesh){this.mesh.removeFromParent();this.mesh.dispose();}
        this.mesh=mesh;
    }

    cast(name) {
        if(this.pending||this.clock-this.last<1.5)return;
        if(this.api.rig()?.limp){this.api.hud('Сначала встаньте');return;}
        if(!this.api.armsLive()||this.clock-(this.riseAt??-Infinity)<2){
            this.riseAt=-Infinity;
            this.release(name);return;
        }
        if(this.clock-(this.lowAt??-Infinity)<3){
            this.pending={name,until:this.clock+3};
            this.api.hud('Теперь поднимите обе руки вместе');return;
        }
        this.api.hud('Опустите обе руки перед собой, затем поднимите их вместе');
    }

    release(name) {
        const S=this.spells,P=this.api.player(),net=this.api.net(),cost=S.noHarm?0:SPELL_COST[name];
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        const id=++S._seq,origin=P.pos.clone(),dir=breakthroughForward(P.yaw);
        if(net?.isClient){
            if(this.payment)return;
            this.payment={id,name,cost};S.mana-=cost;
            net.send({t:'opwallrise',mode:'ask',id,name,dir:dir.toArray()});
            return;
        }
        const job=this.prepare(origin,dir,name);
        if(!job.cells){this.api.hud(breakthroughHint(job.why));return;}
        S.mana-=cost;
        this.last=this.clock;
        this.start(job,net);
        S._succeeded(name);
    }

    prepare(origin,dir,name) {
        const world=this.api.wallWorld;
        if(Math.abs(origin.y-world.floor(origin.x,origin.z,origin.y))>2)return {why:'none'};
        return breakthroughColumns(origin,dir,name==='BreakthroughMaxima',{
            ...world,
            blocked:(x,y,z)=>world.blocked(x,y,z)||this.boxes(x,x,z,z).some(cell=>y>cell.minY&&y<cell.maxY),
        });
    }

    start(job,net,by) {
        this.jobs.push({cells:job.cells.map(cell=>({...cell,wait:0})),done:new Map(),skipped:new Set(),age:0});
        this.appear(job.center,by);
        net?.send({t:'opwallrise',mode:'appear',center:job.center.toArray(),by});
    }

    appear(center,by) {
        const S=this.spells;
        S.sound('thud',center,.85);
        if(center.distanceToSquared(this.api.player().pos)<15**2)S.shake=Math.max(S.shake,.28);
        if(by){
            const npc=this.api.village()?.people.find(person=>person.id===by);
            if(npc){npc.wallPose=.72;npc.castDelay=Math.max(npc.castDelay,.85);}
        }
    }

    message(m, net) {
        if(net.isHost&&m.mode==='ask'&&m.from&&Number.isSafeInteger(m.id)){
            const earlier=this.requests.get(m.from);
            if(earlier?.reply.id===m.id){net.sendTo(m.from,earlier.reply);return;}
            const body=this.spells._bodyOf(m.from),{dir,name}=m;
            const allowed=body&&(name==='Breakthrough'||name==='BreakthroughMaxima')&&
                Array.isArray(dir)&&dir.length===3&&dir.every(Number.isFinite)&&Math.abs(dir[1])<.02&&
                Math.abs(Math.hypot(dir[0],dir[2])-1)<.03&&this.clock-(earlier?.time??-Infinity)>=1.5;
            const job=allowed?this.prepare(body,new Vector3(...dir),name):null;
            const reply={t:'opwallrise',mode:'reply',from:'H',id:m.id,ok:!!job?.cells,why:job?.why};
            this.requests.set(m.from,{reply,time:this.clock});
            net.sendTo(m.from,reply);
            if(job?.cells)this.start(job,net);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reply'&&this.payment?.id===m.id)this.settle(m.ok,m.why);
        if(m.mode==='appear'&&Array.isArray(m.center)&&m.center.length===3&&m.center.every(Number.isFinite))
            this.appear(new Vector3(...m.center),m.by);
        if(m.mode==='cells'&&Array.isArray(m.add)&&Array.isArray(m.remove)){
            this.restore(m.add);
            const at=Array.isArray(m.at)&&m.at.length===3&&m.at.every(Number.isFinite)?new Vector3(...m.at):null;
            for(const cell of m.remove)if(validCell(cell)){
                const c=this.cells.get(cellKey(cell.x,cell.y,cell.z));
                if(c&&at)this.debris(c,at);
                this.remove(cell);
            }
        }
    }

    settle(ok,why) {
        const S=this.spells,{name,cost}=this.payment;
        this.payment=null;
        if(ok){this.last=this.clock;S._succeeded(name);}
        else{
            S.mana=Math.min(S.maxMana,S.mana+cost);
            this.api.hud(breakthroughHint(why));
        }
    }

    update(dt) {
        this.clock+=dt;
        const net=this.api.net();
        if(this.payment&&!net?.isClient)this.settle(false);
        if(this.requests.size)for(const [id,request] of this.requests)if(this.clock-request.time>12)this.requests.delete(id);
        if(this.api.armsLive()){
            const left=this.spells.waterGrip('L')?.relative,right=this.spells.waterGrip('R')?.relative;
            const stance=left&&right&&breakthroughStance(left,right);
            if(stance==='low')this.lowAt=this.clock;
            if(stance==='high'&&this.stance!=='high'&&this.clock-(this.lowAt??-Infinity)<3)this.riseAt=this.clock;
            this.stance=stance;
        }
        if(this.pending){
            const {name,until}=this.pending;
            if(this.clock-(this.riseAt??-Infinity)<.8){
                this.pending=null;this.riseAt=-Infinity;this.release(name);
            }else if(this.clock>until){
                this.pending=null;this.api.hud('Не успели поднять руки');
            }
        }
        if(!net?.isClient&&this.jobs.length)this.grow(dt,net);
        if(!net?.isClient)this.defend(dt,net);
        this.draw();
    }

    defend(dt,net) {
        const S=this.spells,bombs=S.bolts.filter(b=>!b.done&&/^Bombardo(?:Maxima)?$/.test(b.name));
        if(!bombs.length)return;
        for(const npc of this.api.village()?.people||[]){
            if(!npc.mage||npc.dead||npc.rig.limp||npc.wallAt>this.clock||npc.mana<SPELL_COST.Breakthrough)continue;
            const rank={id:npc.id,role:npc.profile.role==='vizier'?'master':npc.maxMana>=100?'adept':'novice'};
            if(knowsCardilon(rank))continue;
            const chest=npc.pos.clone().add(new Vector3(0,1.25,0));
            const bomb=bombs.find(b=>b.by!==npc.id&&b.p.distanceToSquared(chest)>25&&
                incomingBomb({p:b.p,v:b.v,power:b.S.power},chest)&&!S._worldHit(chest,b.p,0));
            if(!bomb){npc.wallThreat=null;continue;}
            const dir=bomb.p.clone().sub(chest).setY(0).normalize();
            if(!npc.wallThreat||npc.wallThreat.bomb!==bomb)npc.wallThreat={bomb,left:cardilonDelay(rank)};
            npc.wallThreat.left-=dt;
            const facing=breakthroughForward(npc.yaw);
            if(facing.dot(dir)<.45||npc.wallThreat.left>0)continue;
            const job=this.prepare(npc.pos,dir,'Breakthrough');
            if(!job.cells)continue;
            npc.wallAt=this.clock+6;
            npc.mana-=SPELL_COST.Breakthrough;
            npc.wallThreat=null;
            this.start(job,net,npc.id);
        }
    }

    grow(dt,net) {
        const targets=this.spells._targets(),add=[];
        for(const job of this.jobs){
            job.age+=dt;
            job.cells=job.cells.filter(cell=>{
                if(job.skipped.has(cell.column))return false;
                if(cell.at>job.age||cell.index>(job.done.get(cell.column)||0))return true;
                if(this.occupied(cell,targets)){
                    cell.wait+=dt;
                    if(cell.wait<BREAKTHROUGH.WAIT)return true;
                    job.skipped.add(cell.column);return false;
                }
                job.done.set(cell.column,cell.index+1);
                const {x,y,z,material}=cell,out={x,y,z,material};
                if(this.add(out)){
                    add.push(out);
                    this.api.raiseWallItems?.(out);
                }
                return false;
            });
        }
        this.jobs=this.jobs.filter(job=>job.cells.length);
        if(add.length)net?.send({t:'opwallrise',mode:'cells',add,remove:[]});
    }

    occupied(cell,targets) {
        if(this.api.wallWorld.blocked(cell.x,cell.y+.13,cell.z)||this.blocks(cell.x,cell.y+.12,cell.z,0,.74))return true;
        return targets.some(target=>{
            const p=target.base||target.pg?.pos;
            const h=target.h||.8;
            return p&&Math.abs(p.x-cell.x)<HALF+target.r&&Math.abs(p.z-cell.z)<HALF+target.r&&p.y<cell.y+1&&p.y+h>cell.y;
        });
    }

    add(cell) {
        const {x,y,z,material}=cell,key=cellKey(x,y,z);
        if(this.cells.has(key))return false;
        const entry={x,y,z,material,minX:x-HALF,maxX:x+HALF,minY:y,maxY:y+1,minZ:z-HALF,maxZ:z+HALF,born:this.clock};
        this.cells.set(key,entry);
        const bin=x+':'+z;
        if(!this.bins.has(bin))this.bins.set(bin,new Set());
        this.bins.get(bin).add(entry);
        this.dirty=true;
        return true;
    }

    remove(cell) {
        const {x,y,z}=cell,key=cellKey(x,y,z),entry=this.cells.get(key);
        if(!entry)return false;
        this.cells.delete(key);
        const bin=x+':'+z,items=this.bins.get(bin);
        items.delete(entry);
        if(!items.size)this.bins.delete(bin);
        this.dirty=true;
        return true;
    }

    boxes(loX,hiX,loZ,hiZ) {
        if(!this.cells.size)return [];
        if((hiX-loX+1)*(hiZ-loZ+1)>this.bins.size*2)
            return [...this.cells.values()].filter(c=>c.minX<=hiX&&c.maxX>=loX&&c.minZ<=hiZ&&c.maxZ>=loZ);
        const out=[];
        for(let x=Math.ceil(loX-HALF);x<=hiX+HALF;x++)
            for(let z=Math.ceil(loZ-HALF);z<=hiZ+HALF;z++)
                for(const box of this.bins.get(x+':'+z)||[])out.push(box);
        return out;
    }

    floor(x,y,z,base,step) {
        for(const box of this.boxes(x,x,z,z))if(box.maxY<=y+step)base=Math.max(base,box.maxY);
        return base;
    }

    blocks(x,y,z,radius,height) {
        return this.boxes(x-radius,x+radius,z-radius,z+radius)
            .some(b=>y<b.maxY-.035&&y+height>b.minY+.035);
    }

    trace(a,b,r) {
        const length=a.distanceTo(b);
        if(length<1e-6||!this.cells.size)return null;
        const ray=new Ray(a,b.clone().sub(a).normalize()),hit=new Vector3();
        const bbox=new Box3();
        let best=null;
        for(const c of this.boxes(Math.min(a.x,b.x)-r,Math.max(a.x,b.x)+r,Math.min(a.z,b.z)-r,Math.max(a.z,b.z)+r)){
            bbox.min.set(c.minX-r,c.minY-r,c.minZ-r);
            bbox.max.set(c.maxX+r,c.maxY+r,c.maxZ+r);
            if(!ray.intersectBox(bbox,hit))continue;
            const t=a.distanceTo(hit)/length;
            if(t>1||best&&t>=best.t)continue;
            const local=hit.clone().sub(new Vector3(c.x,c.y+.5,c.z));
            const ax=Math.abs(local.x),ay=Math.abs(local.y),az=Math.abs(local.z);
            const n=ax>=ay&&ax>=az?new Vector3(Math.sign(local.x),0,0):
                ay>=az?new Vector3(0,Math.sign(local.y),0):new Vector3(0,0,Math.sign(local.z));
            best={t,p:hit.clone(),kind:'wallrise',n,cell:c};
        }
        return best;
    }

    blast(p,radius,block) {
        const net=this.api.net();
        if(net?.isClient)return;
        const remove=this.boxes(p.x-radius,p.x+radius,p.z-radius,p.z+radius)
            .filter(c=>(p.x-c.x)**2+(p.y-c.y-.5)**2+(p.z-c.z)**2<radius**2&&!block?.(c.x,c.y+.5,c.z));
        if(!remove.length)return;
        const unsupported=new Set(remove);
        for(const c of remove)for(const above of this.bins.get(c.x+':'+c.z)||[])if(above.y>c.y&&!block?.(above.x,above.y+.5,above.z))unsupported.add(above);
        for(const c of unsupported){
            this.remove(c);
            this.debris(c,p);
        }
        net?.send({t:'opwallrise',mode:'cells',add:[],remove:[...unsupported].map(({x,y,z})=>({x,y,z})),at:p.toArray()});
    }

    debris(c,p) {
        const point=new Vector3(c.x,c.y+.5,c.z);
        const direction=point.clone().sub(p).normalize().multiplyScalar(2).add(new Vector3(0,2,0));
        this.spells.clods.throwClod(point,direction,COLORS[c.material]??BASE_COLORS[c.material]??COLORS[BLOCK.DIRT],.31,2.2);
    }

    draw() {
        if(!this.dirty&&!this.animating)return;
        if(this.cells.size>this.mesh.instanceMatrix.count)this.batch();
        const matrix=new Matrix4(),color=new Color();
        this.animating=false;
        let index=0;
        for(const c of this.cells.values()){
            const growth=Math.min(1,.12+(this.clock-c.born)*7);
            this.animating||=growth<1;
            matrix.makeScale(1.02,growth,1.02).setPosition(c.x,c.y+growth*.5,c.z);
            this.mesh.setMatrixAt(index,matrix);
            const shade=.84+.16*Math.sin(c.x*12.37+c.y*9.16+c.z*17.22)**2;
            this.mesh.setColorAt(index++,color.setHex(COLORS[c.material]??BASE_COLORS[c.material]??COLORS[BLOCK.DIRT]).multiplyScalar(shade));
        }
        this.mesh.count=index;
        this.mesh.instanceMatrix.needsUpdate=true;
        if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;
        this.dirty=false;
    }

    snapshot() {
        return [...this.cells.values()].map(({x,y,z,material})=>({x,y,z,material}));
    }

    restore(cells) {
        if(!Array.isArray(cells))return;
        for(const c of cells)if(validCell(c))this.add(c);
    }

    sync(id,net) {
        const all=this.snapshot();
        for(let i=0;i<all.length;i+=120)net.sendTo(id,{t:'opwallrise',mode:'cells',from:'H',add:all.slice(i,i+120),remove:[]});
    }
}
