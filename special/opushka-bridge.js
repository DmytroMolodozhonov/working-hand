import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { BLOCK, BASE_COLORS } from '../src/world/Terrain.js';
import { ICE_BLOCK } from '../src/world/IceCastle.js';
import { BRIDGE, aroundBlocks, bridgeExtra, bridgeHint, bridgePlan } from '../src/game/Bridge.js';
import { SHAPE, cornerHeights, shapeTop } from '../src/world/BlockShapes.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';
import { RigidProp } from '../src/game/RigidProp.js';

const name='CreateBridge',half=.5,thin=.12;
export const PANEL_X=27,PANEL_Z=28,ROOF_SLAB=29;
const panel=shape=>shape===PANEL_X||shape===PANEL_Z;
const halfX=shape=>shape===PANEL_Z?thin:half;
const halfZ=shape=>shape===PANEL_X?thin:half;
const footprint=(cell,x,z,r=0)=>Math.abs(cell.x-x)<=halfX(cell.shape)+r&&Math.abs(cell.z-z)<=halfZ(cell.shape)+r;
const iceMaterials=new Set([BLOCK.ICE,...Object.values(ICE_BLOCK)]);
const colors={
    [ICE_BLOCK.WALL]:0x75b8ce,[ICE_BLOCK.FLOOR]:0x9dd5e9,[ICE_BLOCK.GLOW]:0xc6f3fc,[ICE_BLOCK.DARK]:0x4f91ac,
    [BLOCK.COBBLE]:0x817970,[BLOCK.BRICK]:0xa07861,[BLOCK.STONE]:0x7d7b77,
    [BLOCK.PLANKS]:0xa18457,[BLOCK.PLANKS_DARK]:0x736148,
    [BLOCK.ICE]:0xaad9e5,[BLOCK.GRASS]:0x716650,[BLOCK.DIRT]:0x705943,[BLOCK.SAND]:0xa48a60,[BLOCK.SNOW]:0xc3c6bf,
};

const keyOf=(x,y,z)=>x+':'+Math.round(y*1000)+':'+z;
const vec=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

function scaledTop(shape,x,z) {
    return panel(shape)?1:shape===ROOF_SLAB?.17:shape===SHAPE.SLAB?.34:shapeTop(shape,x,z);
}

function makeGeometry(shape) {
    if(panel(shape))return new BoxGeometry(halfX(shape)*2,1,halfZ(shape)*2).translate(0,.50,0);
    if(!shape||shape===SHAPE.SLAB||shape===ROOF_SLAB){
        const h=scaledTop(shape,0,0);
        return new BoxGeometry(.995,h,.995).translate(0,h*.5,0);
    }
    const heights=cornerHeights(shape),v=[[-half,0,-half],[half,0,-half],[-half,0,half],[half,0,half]];
    const points=v.concat(v.map(([x,_y,z],i)=>[x,heights[i],z]));
    const faces=[0,1,3,0,3,2,4,6,7,4,7,5,0,4,5,0,5,1,1,5,7,1,7,3,3,7,6,3,6,2,2,6,4,2,4,0];
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(faces.flatMap(i=>points[i]),3));
    geometry.computeVertexNormals();
    return geometry;
}

export class OpushkaBridge {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.cells=new Map();
        this.ice=new Set();
        this.bins=new Map();
        this.jobs=[];
        this.batches=new Map();
        this.latest=new Map();
        this.debris=[];
        this.debrisMaterials=new Map();
        this.debrisWorld={ground:(x,z,y)=>this.api.liftFloor(x,z,y+.2)};
        this.clock=0;
        this.lastAt=-Infinity;
        this.pending=null;
        this.mat=new MeshStandardMaterial({roughness:.92});
        this.mat.onBeforeCompile=shader=>{
            shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vBridgePoint;')
                .replace('#include <begin_vertex>','#include <begin_vertex>\nvBridgePoint=(instanceMatrix*vec4(position,1.)).xyz;');
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vBridgePoint;')
                .replace('#include <color_fragment>',`#include <color_fragment>
                    float grain=sin(vBridgePoint.x*110.+vBridgePoint.z*14.+sin(vBridgePoint.z*3.)*.9);
                    float flecks=sin(dot(vBridgePoint,vec3(171.,139.,97.)))*sin(dot(vBridgePoint,vec3(67.,107.,211.)));
                    diffuseColor.rgb*=.95+.045*grain+.052*flecks;`);
        };
    }

    aimHit(o,d) {
        for(let from=0;from<BRIDGE.REACH;from+=10){
            const a=o.clone().addScaledVector(d,from),b=o.clone().addScaledVector(d,Math.min(BRIDGE.REACH,from+10));
            const hit=this.spells._worldHit(a,b,0);
            if(hit)return hit;
        }
        return null;
    }

    plan(p,o,d) {
        const {api}=this,hit=this.aimHit(o,d);
        if(!hit)return {why:'target'};
        const pt=hit.p;
        const near={x:Math.round(p.x),L:Math.round(p.y)-1,z:Math.round(p.z)};
        const far={x:Math.round(pt.x),L:Math.round(pt.y)-1,z:Math.round(pt.z)};
        const dx=far.x-near.x,dz=far.z-near.z,len2=dx*dx+dz*dz;
        if(!len2)return {why:'near'};
        const off0=p.y-near.L-1,off1=pt.y-far.L-1;
        const offset=(x,z)=>off0+(off1-off0)*Math.max(0,Math.min(1,((x-near.x)*dx+(z-near.z)*dz)/len2));
        const world=api.wallWorld;
        const get=(x,L,z)=>{
            const y=L+offset(x,z)+.22,structure=api.stitchMaterial?.(x,y,z);
            if(structure&&structure!==BLOCK.WATER)return structure;
            if(this.blocks(x,y,z,0,.15))return BLOCK.STONE;
            if(api.solid(x,y,z)>=.025)return world.material(x,y,z);
            if(world.blocked(x,y,z))return BLOCK.STONE;
            return api.waterAt(x,z)&&y<0?BLOCK.WATER:BLOCK.AIR;
        };
        const plan=bridgePlan(get,near,far,(x,z)=>Math.abs(x)<=620&&Math.abs(z)<=620,aroundBlocks(get,near));
        if(!plan.cells)return plan;
        const cells=new Map(),length=Math.sqrt(len2);
        for(const [x,y,z,material,t,shape] of plan.cells){
            const floor=y+offset(x,z),key=keyOf(x,floor,z);
            cells.set(key,{x,y:floor,z,material,shape,hp:4,at:t*(BRIDGE.GROW+(BRIDGE.GROW_MAX-BRIDGE.GROW)*length/BRIDGE.MAX),wait:0});
        }
        this.bankRamps(cells,dx,dz);
        return {cells:[...cells.values()],p:p.clone(),at:pt.clone(),length};
    }

    bankRamps(cells,dx,dz) {
        const columns=new Map(),world=this.api.wallWorld;
        const xAxis=Math.abs(dx)>=Math.abs(dz),ux=xAxis?Math.sign(dx):0,uz=xAxis?0:Math.sign(dz);
        const ramp=(x,z)=>x?(x>0?SHAPE.RAMP_PX:SHAPE.RAMP_NX):(z>0?SHAPE.RAMP_PZ:SHAPE.RAMP_NZ);
        for(const part of cells.values()){
            const key=part.x+':'+part.z;
            if(!columns.has(key))columns.set(key,[]);
            columns.get(key).push(part);
        }
        for(const c of cells.values()){
            if(c.shape!==SHAPE.FULL)continue;
            for(const side of [-1,1]){
                const x=c.x+ux*side,z=c.z+uz*side;
                if(columns.get(x+':'+z)?.some(next=>Math.abs(c.y-next.y)<.65))continue;
                const ground=world.floor(x,z,c.y+1),step=c.y+1-ground;
                if(!Number.isFinite(ground)||step<.36||step>1.15||world.wet(x,ground,z))continue;
                c.shape=ramp(-ux*side,-uz*side);
                break;
            }
        }
    }

    cost(length) {return this.spells.noHarm?0:(SPELL_COST[name]+bridgeExtra(length))*elementK(this.api.element(),name);}

    cast() {
        const {spells:S,api}=this,P=api.player(),net=api.net();
        if(this.pending||this.clock-this.lastAt<1.5)return;
        if(!api.wandHeld?.()&&!S.noHarm&&api.element?.()!=='earth'){api.hud('Возьмите палочку и направьте её на опору');return;}
        if(api.armRaised(api.wandHand?.()||'R')===false){api.hud('Поднимите палочку и направьте на опору');return;}
        const {o,d}=S.aim(false),plan=this.plan(P.pos,o,d);
        if(!plan.cells){api.hud(plan.why==='target'?'Направьте палочку на твёрдую опору в пределах 200 м':bridgeHint(plan.why));return;}
        const cost=this.cost(plan.length);
        if(S.mana<cost){api.hud('Для моста нужно '+cost+' маны');return;}
        S.mana-=cost;S.noteInvisibleAction(S._myId());this.lastAt=this.clock;
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost,until:this.clock+7};
            net.send({t:'opbridge',mode:'ask',id,o:o.toArray(),d:d.toArray()});
            return;
        }
        this.start(plan,S._myId(),id);
        S._succeeded(name);
    }

    start(plan,by,id) {
        this.jobs.push({by,id,cells:plan.cells,age:0});
        const packet={t:'opbridge',mode:'start',by,id,p:plan.p.toArray(),at:plan.at.toArray()};
        this.show(plan.p,plan.at);
        this.api.net()?.send(packet);
        return packet;
    }

    show(p,at) {
        const S=this.spells;
        S.flash(p,0xc9a66c,2.4,.35);S.flash(at,0xdcd1ae,1,.40);
        S.sound('earth',p,.46);
    }

    update(dt) {
        this.clock+=dt;
        if(this.ice.size)this.melt();
        const net=this.api.net();
        if(this.pending&&(!net?.isClient||this.clock>=this.pending.until))this.refund();
        if(!net?.isClient&&this.jobs.length)this.grow(dt,net);
        if(this.dirty){this.dirty=false;this.draw();}
        for(let i=this.debris.length-1;i>=0;i--){
            const d=this.debris[i];
            d.left-=dt;
            if(d.left<=0){d.body.obj.removeFromParent();this.debris.splice(i,1);}
            else d.body.step(dt,this.debrisWorld);
        }
    }

    grow(dt,net) {
        const bodies=this.spells._targets(),made=[];
        for(const job of this.jobs){
            job.age+=dt;
            job.cells=job.cells.filter(cell=>{
                if(cell.at>job.age)return true;
                if(bodies.some(body=>this.occupied(cell,body))){cell.wait+=dt;return cell.wait<BRIDGE.WAIT;}
                if(this.api.wallWorld.blocked(cell.x,cell.y+.22,cell.z))return false;
                if(this.add(cell))made.push(this.pack(cell));
                return false;
            });
        }
        this.jobs=this.jobs.filter(job=>job.cells.length);
        for(let i=0;i<made.length;i+=100)net?.send({t:'opbridge',mode:'cells',add:made.slice(i,i+100)});
    }

    occupied(cell,body) {
        const p=body.base||body.pg?.pos||body.c;
        return p&&footprint(cell,p.x,p.z,body.r)&&
            p.y<this.top(cell,p.x,p.z)-.015&&p.y+(body.h||.8)>this.bottom(cell,p.x,p.z)+.025;
    }

    add(c) {
        const key=keyOf(c.x,c.y,c.z);
        if(this.cells.has(key))return false;
        const cell={x:c.x,y:c.y,z:c.z,shape:c.shape,material:c.material,hp:c.hp,key,until:c.until,sx:c.sx||0,sz:c.sz||0};
        const bin=c.x+':'+c.z;
        if(!this.bins.has(bin))this.bins.set(bin,new Set());
        this.bins.get(bin).add(cell);this.cells.set(key,cell);this.dirty=true;
        if(cell.until!=null)this.ice.add(cell);
        return true;
    }

    pack(c) {
        const row=[c.x,c.y,c.z,c.material,c.shape,c.hp];
        const life=c.until==null?0:Math.max(.001,c.until-this.clock),sx=c.sx||0,sz=c.sz||0;
        if(sx||sz)row.push(life,sx,sz);
        else if(life)row.push(life);
        return row;
    }

    placeBuild(cell) { return this.placeBuilds([cell])>0; }

    placeBuilds(cells) {
        const placed=[];
        for(const cell of cells)if(this.add(cell))placed.push(this.pack(cell));
        for(let i=0;i<placed.length;i+=100)this.api.net()?.send({t:'opbridge',mode:'cells',add:placed.slice(i,i+100)});
        return placed.length;
    }

    moveBuilds(changes) {
        const removed=[],placed=[],moved=[];
        for(const {from,to} of changes){
            const cell=this.cells.get(keyOf(from.x,from.y,from.z));
            if(!cell)continue;
            const next=keyOf(cell.x,to.y,cell.z);
            if(next!==cell.key&&this.cells.has(next))continue;
            this.remove(cell);
            removed.push(cell.key);
            placed.push({...cell,...to});
            moved.push({from,to});
        }
        const net=this.api.net();
        for(let i=0;i<removed.length;i+=100)net?.send({t:'opbridge',mode:'cells',gone:removed.slice(i,i+100),melt:true});
        this.placeBuilds(placed);
        return moved;
    }

    melt() {
        const gone=[];
        for(const cell of this.ice){
            if(this.clock<cell.until)continue;
            this.remove(cell);
            if(!this.api.net()?.isClient)gone.push(cell.key);
        }
        for(let i=0;i<gone.length;i+=100)this.api.net()?.send({t:'opbridge',mode:'cells',gone:gone.slice(i,i+100),melt:true});
    }

    remove(cell) {
        const bin=cell.x+':'+cell.z,list=this.bins.get(bin);
        list.delete(cell);if(!list.size)this.bins.delete(bin);
        this.cells.delete(cell.key);this.ice.delete(cell);this.dirty=true;
    }

    draw() {
        const groups=new Map(),matrix=new Matrix4(),tint=new Color();
        for(const c of this.cells.values()){
            if(!groups.has(c.shape))groups.set(c.shape,[]);
            groups.get(c.shape).push(c);
        }
        for(const [shape,mesh] of this.batches)if(!groups.has(shape))mesh.count=0;
        for(const [shape,items] of groups){
            let mesh=this.batches.get(shape);
            if(!mesh||mesh.instanceMatrix.count<items.length){
                const geo=mesh?.geometry||makeGeometry(shape);
                if(mesh){mesh.removeFromParent();mesh.dispose();}
                mesh=new InstancedMesh(geo,this.mat,Math.max(32,items.length*2));
                mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true;
                this.batches.set(shape,mesh);this.api.scene.add(mesh);
            }
            mesh.count=items.length;
            for(let i=0;i<items.length;i++){
                const c=items[i],grain=Math.sin(c.x*67.3+c.z*53.9+c.y*7.2);
                if(c.sx||c.sz)matrix.set(1,0,0,c.x,c.sx,1,c.sz,c.y,0,0,1,c.z,0,0,0,1);
                else matrix.makeTranslation(c.x,c.y,c.z);
                mesh.setMatrixAt(i,matrix);
                tint.setHex(colors[c.material]??BASE_COLORS[c.material]??0x897d69).multiplyScalar(.95+.055*grain);
                mesh.setColorAt(i,tint);
            }
            mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
        }
    }

    bottom(c,x,z) {return c.y+(c.sx||0)*(x-c.x)+(c.sz||0)*(z-c.z);}

    top(c,x,z) {return this.bottom(c,x,z)+scaledTop(c.shape,x-c.x+half,z-c.z+half);}

    floor(x,y,z,base,step=.38) {
        for(const c of this.bins.get(Math.round(x)+':'+Math.round(z))||[]){
            if(!footprint(c,x,z))continue;
            const top=this.top(c,x,z);
            if(top<=y+step)base=Math.max(base,top);
        }
        return base;
    }

    solidCell(x,y,z,r,h) {
        for(let i=Math.ceil(x-r-half);i<=x+r+half;i++)for(let j=Math.ceil(z-r-half);j<=z+r+half;j++)
            for(const c of this.bins.get(i+':'+j)||[])
                if(footprint(c,x,z,r)&&y<this.top(c,x,z)-.035&&y+h>this.bottom(c,x,z)+.035)return c;
        return null;
    }

    blocks(x,y,z,r,h) { return !!this.solidCell(x,y,z,r,h); }

    boxes(loX,hiX,loZ,hiZ) {
        if(!this.cells.size)return [];
        const columns=[];
        if((hiX-loX+1)*(hiZ-loZ+1)>this.bins.size*2){
            for(const c of this.cells.values())if(c.x+half>=loX&&c.x-half<=hiX&&c.z+half>=loZ&&c.z-half<=hiZ)columns.push(c);
        }else{
            for(let x=Math.ceil(loX-half);x<=hiX+half;x++)for(let z=Math.ceil(loZ-half);z<=hiZ+half;z++)
                for(const c of this.bins.get(x+':'+z)||[])columns.push(c);
        }
        return columns.map(c=>{
            const x=halfX(c.shape),z=halfZ(c.shape),rise=Math.abs(c.sx)*x+Math.abs(c.sz)*z;
            return {minX:c.x-x,maxX:c.x+x,minY:c.y-rise,maxY:c.y+rise+scaledTop(c.shape,.5,.5),minZ:c.z-z,maxZ:c.z+z};
        });
    }

    trace(a,b,r) {
        if(!this.cells.size)return null;
        const n=Math.max(1,Math.ceil(a.distanceTo(b)/.12)),p=new Vector3();
        for(let i=1;i<=n;i++){
            p.copy(a).lerp(b,i/n);
            const cell=this.solidCell(p.x,p.y-r,p.z,r,r*2+.018);
            if(!cell)continue;
            const normal=new Vector3(0,1,0),prev=a.clone().lerp(b,(i-1)/n);
            if(prev.y+r<=this.bottom(cell,prev.x,prev.z)+.035)normal.set(cell.sx||0,-1,cell.sz||0).normalize();
            else if(panel(cell.shape)&&prev.y-r<cell.y+.965){
                normal.y=0;
                if(cell.shape===PANEL_X)normal.z=a.z<b.z?-1:1;
                else normal.x=a.x<b.x?-1:1;
            }
            else if(cell.sx||cell.sz)normal.set(-cell.sx,1,-cell.sz).normalize();
            return {kind:'bridge',t:i/n,p:p.clone(),n:normal,cell};
        }
        return null;
    }

    isIce(cell) {return !!cell&&iceMaterials.has(cell.material);}

    heat(point,radius,force) {
        const net=this.api.net();
        if(net?.isClient)return false;
        const melted=[],damaged=[];
        for(let x=Math.ceil(point.x-radius);x<=point.x+radius;x++)for(let z=Math.ceil(point.z-radius);z<=point.z+radius;z++){
            for(const cell of this.bins.get(x+':'+z)||[]){
                if(!iceMaterials.has(cell.material))continue;
                const p=new Vector3(x,cell.y+.4,z),d=p.distanceTo(point);
                if(d>=radius||this.spells.wards?.shields(point,p))continue;
                cell.hp-=force*(1-d/radius);
                if(cell.hp>0)damaged.push(this.pack(cell));
                else{
                    melted.push(cell.key);
                    this.remove(cell);
                }
            }
        }
        for(let i=0;i<melted.length;i+=100)net?.send({t:'opbridge',mode:'cells',gone:melted.slice(i,i+100),melt:true});
        for(let i=0;i<damaged.length;i+=100)net?.send({t:'opbridge',mode:'cells',add:damaged.slice(i,i+100)});
        return melted.length+damaged.length>0;
    }

    blast(p,radius,force,block) {
        if(this.api.net()?.isClient||!this.cells.size)return;
        const gone=[],changed=[],severed=[];
        for(let x=Math.ceil(p.x-radius-half);x<=p.x+radius+half;x++)for(let z=Math.ceil(p.z-radius-half);z<=p.z+radius+half;z++){
            const list=this.bins.get(x+':'+z);
            for(const c of list||[]){
                const distance=Math.hypot(x-p.x,c.y+.35-p.y,z-p.z);
                if(distance>=radius||block?.(x,c.y+.35,z))continue;
                c.hp-=force*(1-distance/radius);
                if(c.hp<=0){this.remove(c);gone.push(c.key);severed.push(c);this.fragment(c,p);}
                else changed.push(c);
            }
        }
        if(gone.length&&!this.jobs.length){
            const unsupported=new Set(this.unsupported());
            for(let i=0;i<severed.length;i++)for(const c of this.neighbors(severed[i])){
                if(!unsupported.delete(c)||block?.(c.x,c.y+.35,c.z))continue;
                severed.push(c);
                this.remove(c);gone.push(c.key);this.fragment(c,p,true);
            }
        }
        for(let i=0;i<gone.length;i+=100)this.api.net()?.send({t:'opbridge',mode:'cells',gone:gone.slice(i,i+100),p:p.toArray()});
        const damaged=changed.filter(c=>this.cells.has(c.key)).map(c=>this.pack(c));
        for(let i=0;i<damaged.length;i+=100)this.api.net()?.send({t:'opbridge',mode:'cells',add:damaged.slice(i,i+100)});
    }

    unsupported() {
        const {api}=this,supported=new Set(),queue=[];
        for(const c of this.cells.values()){
            if(!api.wallWorld.blocked(c.x,c.y-.15,c.z)&&
                ![[-1,0],[1,0],[0,-1],[0,1]].some(([x,z])=>api.solid(c.x+x,c.y+.22,c.z+z)>.075))continue;
            supported.add(c);queue.push(c);
        }
        for(let i=0;i<queue.length;i++){
            for(const n of this.neighbors(queue[i])){
                if(supported.has(n))continue;
                supported.add(n);queue.push(n);
            }
        }
        return [...this.cells.values()].filter(c=>!supported.has(c));
    }

    *neighbors(c) {
        for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)
            for(const n of this.bins.get((c.x+dx)+':'+(c.z+dz))||[])
                if(n!==c&&Math.abs(n.y-c.y)<=1.15)yield n;
    }

    fragment(c,impact,collapse=false) {
        const p=new Vector3(c.x,c.y+.3,c.z);
        this.spells.masonryDust(p,.35,collapse);
        if(this.debris.length>=64)return;
        let mat=this.debrisMaterials.get(c.material);
        if(!mat){mat=new MeshStandardMaterial({color:colors[c.material]??BASE_COLORS[c.material]??0x897d69,roughness:.95});this.debrisMaterials.set(c.material,mat);}
        this.debrisGeometry??=new BoxGeometry(.63,.28,.54);
        const mesh=new Mesh(this.debrisGeometry,mat);
        mesh.position.copy(p);
        mesh.castShadow=mesh.receiveShadow=true;
        this.api.scene.add(mesh);
        const v=p.clone().sub(impact).normalize().multiplyScalar(collapse?.35:1.8);
        v.y=collapse?-.25:.8+Math.random()*1.1;
        const spin=new Vector3(.4+Math.random(),Math.random()*.7,Math.random()-.5);
        this.debris.push({body:new RigidProp(mesh,{vel:v,spin,e:.14,mu:.82}),left:4});
    }

    restore(rows) {
        if(!Array.isArray(rows))return;
        for(const row of rows){
            if(!Array.isArray(row)||(row.length!==6&&row.length!==7&&row.length!==9)||!row.every(Number.isFinite))continue;
            const [x,y,z,material,shape,hp,life,sx=0,sz=0]=row;
            if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||Math.abs(x)>620||Math.abs(z)>620||Math.abs(y)>350||
                !Number.isInteger(material)||!Number.isInteger(shape)||shape<0||shape>SHAPE.RAMP_NZ&&!panel(shape)&&shape!==ROOF_SLAB||hp<=0||hp>4||life!=null&&(life>0&&!iceMaterials.has(material)||life<0||life>2880)||Math.abs(sx)>6||Math.abs(sz)>6)continue;
            const existing=this.cells.get(keyOf(x,y,z));
            if(existing)existing.hp=Math.min(existing.hp,hp);
            else this.add({x,y,z,material,shape,hp,until:life?this.clock+life:undefined,sx,sz});
        }
    }

    snapshot() { return [...this.cells.values()].map(c=>this.pack(c)); }

    receive(m,net) {
        const {spells:S,api}=this;
        if(net.isHost&&m.mode==='ask'&&typeof m.from==='string'&&Number.isSafeInteger(m.id)&&vec(m.o)&&vec(m.d)){
            const previous=this.latest.get(m.from);
            if(previous&&m.id<=previous.id){if(m.id===previous.id)net.sendTo(m.from,previous);return;}
            const peer=api.remotes().get(m.from),pose=peer?.target;
            const p=pose&&new Vector3(pose.x,pose.y,pose.z),o=new Vector3(...m.o),d=new Vector3(...m.d);
            const plan=p&&!peer.dead&&p.distanceToSquared(o)<4**2&&Math.abs(d.lengthSq()-1)<.12?this.plan(p,o,d):null;
            if(plan?.cells){
                const start=this.start(plan,m.from,m.id);
                this.latest.set(m.from,{...start,from:'H'});
            }else{
                const reject={t:'opbridge',from:'H',mode:'reject',id:m.id};
                this.latest.set(m.from,reject);net.sendTo(m.from,reject);
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending?.id===m.id){this.refund();return;}
        if(m.mode==='start'&&vec(m.p)&&vec(m.at)){
            this.show(new Vector3(...m.p),new Vector3(...m.at));
            if(m.by===S._myId()&&this.pending?.id===m.id){this.pending=null;S._succeeded(name);}
            return;
        }
        if(m.mode!=='cells')return;
        if(Array.isArray(m.add)&&m.add.length<=100)this.restore(m.add);
        if(Array.isArray(m.gone)&&m.gone.length<=100)for(const key of m.gone){
            const c=this.cells.get(key);
            if(c){this.remove(c);if(!m.melt)this.fragment(c,vec(m.p)?new Vector3(...m.p):new Vector3(c.x,c.y,c.z));}
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);this.pending=null;this.lastAt=-Infinity;
        this.api.hud('Мост не построен. Мана возвращена');
    }

    sync(id,net) {
        const rows=this.snapshot();
        for(let i=0;i<rows.length;i+=100)net.sendTo(id,{t:'opbridge',from:'H',mode:'cells',add:rows.slice(i,i+100)});
    }
}
