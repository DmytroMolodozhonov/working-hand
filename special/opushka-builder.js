import { Vector3 } from 'three';
import { BLOCK, BASE_COLORS, isWood } from '../src/world/Terrain.js';
import { SHAPE } from '../src/world/BlockShapes.js';
import { PANEL_X, PANEL_Z, ROOF_SLAB } from './opushka-bridge.js';
import { BUILD_SPELLS } from '../src/game/Builder.js';
import { inWard, mayPass } from '../src/game/HouseWards.js';
import { elementK } from '../src/game/HeroElement.js';

const FLOOR='CreateFloor', WALL='CreateWall', CEILING='CreateCeiling', ROOF='BuildRoof';
const LIFE=24*60, SPAN=6, CEILING_RISE=3.55;
const actionByName={ [FLOOR]:'ask',[WALL]:'wall-ask',[CEILING]:'ceiling-ask',[ROOF]:'roof-ask' };
const roofStart=()=>({minX:0,maxX:0,minZ:0,maxZ:0,cells:new Map()});
const keyOf=(x,z,layer)=>x+':'+z+':'+layer;
const MATERIALS=new Set([BLOCK.ICE,BLOCK.COBBLE,BLOCK.STONE,BLOCK.BRICK,BLOCK.SAND]);
const materialOK=m=>Number.isInteger(m)&&(MATERIALS.has(m)||isWood(m));
const validVector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

export class OpushkaBuilder {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.clock=0;
        this.stroke=null;
        this.pending=null;
    }

    aim() {
        const {api,spells:S}=this,main=api.wandHand(),off=main==='L'?'R':'L';
        const side=api.wandHeld()||api.armRaised(main)?main:off;
        if(!api.armsLive())return S.aim(false);
        if(!api.armRaised(side))return null;
        if(api.wandHeld())return S.aim(false);
        const hand=S.waterGrip(side);
        return hand?{o:hand.p,d:hand.d}:null;
    }

    source() {
        const S=this.spells,inv=this.api.inventory(),water=S.waterball.state;
        if(water&&water.volume>=.12&&!water.forming)return {water,material:BLOCK.ICE};
        for(const side of [inv.off,inv.main]){
            const item=inv.held[side]?.item;
            if(!item)continue;
            const material=item.kind==='logs'?BLOCK.PLANKS:
                item.kind==='res'||item.kind==='blocks'?item.block:null;
            if(materialOK(material))return {item,side,material};
        }
        return S.noHarm?{material:BLOCK.PLANKS}:null;
    }

    available(source) {
        if(!source)return false;
        if(this.spells.noHarm)return true;
        if(source.water)return this.spells.waterball.state===source.water&&source.water.volume>=.12;
        return this.api.inventory().held[source.side]?.item===source.item&&(source.item.count||1)>0;
    }

    spend(source) {
        if(this.spells.noHarm)return;
        if(source.water){
            source.water.volume-=.25;
            if(source.water.volume<.12)this.spells.waterball.drop();
            return;
        }
        source.item.count=(source.item.count||1)-1;
        const inv=this.api.inventory();
        if(source.item.count<=0){
            if(inv.held[source.side]?.item===source.item)inv.release(source.side);
            const slot=inv.slots.indexOf(source.item);
            if(slot>=0)inv.slots[slot]=null;
            const loose=inv.loose.find(entry=>entry.item===source.item);
            if(loose)inv.discardLoose(loose);
        }
        inv._render();
    }

    anchor(o,d,material,name=FLOOR,axisX=true,pos=this.api.player().pos) {
        const S=this.spells,hit=S._worldHit(o,o.clone().addScaledVector(d,14),0,true);
        if(name===CEILING||name===ROOF){
            if(hit?.kind==='ward')return null;
            const target=hit?.p||pos.clone().addScaledVector(new Vector3(d.x,0,d.z).normalize(),3);
            const x=Math.round(target.x),z=Math.round(target.z);
            const floor=this.api.liftFloor(x,z,pos.y+.23);
            const y=Math.round((floor+CEILING_RISE)*1000)/1000;
            if(!Number.isFinite(y)||y-o.y>8||o.y-y>8)return null;
            return {x,y,z,material,name,shape:name===ROOF?ROOF_SLAB:SHAPE.SLAB};
        }
        if(!hit||!['ground','house','bridge','water'].includes(hit.kind)||hit.kind==='water'&&material!==BLOCK.ICE)return null;
        const x=Math.round(hit.p.x),z=Math.round(hit.p.z);
        const floor=hit.kind==='water'?hit.p.y:this.api.liftFloor(x,z,hit.p.y+.23);
        if(Math.abs(hit.p.y-floor)>.45)return null;
        const y=Math.round(floor*1000)/1000;
        return {x,y,z,material,name,shape:name===WALL?(axisX?PANEL_X:PANEL_Z):SHAPE.SLAB};
    }

    roofArea(stroke,reach) {
        if(!stroke.roof)return null;
        const {minX,maxX,minZ,maxZ}=stroke.roof;
        return {minX:Math.min(minX,reach.dx),maxX:Math.max(maxX,reach.dx),
            minZ:Math.min(minZ,reach.dz),maxZ:Math.max(maxZ,reach.dz)};
    }

    roofPitch(anchor,rect,x,z) {
        const alongX=rect.maxX-rect.minX>=rect.maxZ-rect.minZ;
        const [low,high]=alongX?[rect.minZ,rect.maxZ]:[rect.minX,rect.maxX];
        const u=alongX?z-anchor.z:x-anchor.x,center=(low+high)*.5;
        const pitch=Math.sign(center-u)*.64;
        const lift=Math.min(u-low,high-u)*.64;
        const y=anchor.y+lift-(pitch===0&&high>low?.32:0);
        return {y,sx:alongX?0:pitch,sz:alongX?pitch:0};
    }

    addPanel(stroke,cell,area) {
        const B=this.spells.bridge;
        if(!B.placeBuild(cell))return false;
        if(!area)return true;
        const {roof,origin}=stroke;
        const rectChanged=area.minX!==roof.minX||area.maxX!==roof.maxX||area.minZ!==roof.minZ||area.maxZ!==roof.maxZ;
        if(rectChanged){
            Object.assign(roof,area);
            const changes=[],actors=this.spells._targets();
            for(const from of roof.cells.values()){
                const to=this.roofPitch(origin,area,from.x,from.z);
                if(to.y===from.y&&to.sx===from.sx&&to.sz===from.sz||actors.some(body=>B.occupied({...from,...to},body)))continue;
                changes.push({from,to});
            }
            for(const {from,to} of B.moveBuilds(changes))Object.assign(from,to);
        }
        roof.cells.set(keyOf(cell.x,cell.z,0),cell);
        return true;
    }

    place(anchor,x,z,by,layer=0,area=null) {
        const {api,spells:S}=this,{material,shape}=anchor;
        const pitch=area?this.roofPitch(anchor,area,x,z):{y:anchor.y+layer};
        const {y}=pitch;
        const p=new Vector3(x,y+.16,z),bridge=S.bridge,wall=anchor.name===WALL;
        if(Math.abs(x)>617||Math.abs(z)>617||Math.abs(x-anchor.x)>SPAN||Math.abs(z-anchor.z)>SPAN||
            api.wallWorld.blocked(x,p.y,z)||wall&&api.wallWorld.blocked(x,y+.80,z)||
            bridge.blocks(x,y+.06,z,wall?.08:.39,wall?.90:.24)||
            S.breakthrough?.blocks(x,y+.06,z,.39,.24))return null;
        for(const ward of S.wards.list.values()){
            if(inWard(ward,p)&&!mayPass(ward,S.wards.keyOf(by))&&!ward.ids?.includes(by))return null;
        }
        const yGround=api.liftFloor(x,z,y+.15);
        const overWater=api.wallWorld.wet(x,y,z);
        const connected=[[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dz])=>bridge.blocks(x+dx,y+.12,z+dz,0,.08));
        if(anchor.name!==CEILING&&anchor.name!==ROOF&&yGround<y-.34&&!connected&&!(layer===0&&overWater&&material===BLOCK.ICE))return null;
        const cell={x,z,...pitch,material,shape,hp:material===BLOCK.ICE?1.2:isWood(material)?2:4,
            until:material===BLOCK.ICE?bridge.clock+LIFE:undefined};
        if(S._targets().some(body=>bridge.occupied(cell,body)))return null;
        return cell;
    }

    cast(name=FLOOR) {
        const S=this.spells,{api}=this,by=S._myId();
        if(this.pending)return;
        this.stop();
        const source=this.source(),aim=this.aim();
        if(!aim){api.hud('Поднимите руку и покажите место для постройки');return;}
        if(!source){api.hud('Возьмите строительный материал или водяной шар');return;}
        const yaw=api.player().faceYaw||0,axisX=Math.abs(Math.cos(yaw))>=Math.abs(Math.sin(yaw));
        const origin=this.anchor(aim.o,aim.d,source.material,name,axisX);
        if(!origin||!this.place(origin,origin.x,origin.z,by)){api.hud('Укажите свободное место на опоре');return;}
        const cost=S.noHarm?0:BUILD_SPELLS[name].cost*elementK(api.element(),name);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        this.stroke={origin,source,cost,id:++S._seq,end:this.clock+14,at:0,low:0,visited:new Set(),first:true,
            startO:aim.o.clone(),startD:aim.d.clone(),roof:name===ROOF?roofStart():null};
        this.add(origin.x,origin.z,0,aim,{dx:0,dz:0,dy:0});
    }

    add(x,z,layer,aim,reach) {
        const S=this.spells,net=this.api.net(),stroke=this.stroke,area=this.roofArea(stroke,reach);
        const point=this.place(stroke.origin,x,z,S._myId(),layer,area);
        const key=keyOf(x,z,layer);
        if(!point){stroke.visited.add(key);return;}
        if(net?.isClient){
            const {name,material,shape}=stroke.origin,extended=name!==FLOOR;
            this.pending={stroke,key,wireKey:extended?key:x+':'+z,point,area,until:this.clock+6};
            net.send({t:'opfloor',a:actionByName[name],id:stroke.id,first:stroke.first,x,z,m:material,
                ...(extended?{name,layer,axisX:shape===PANEL_X}:{}),o:aim.o.toArray(),d:aim.d.toArray()});
        }else if(this.addPanel(stroke,point,area))this.confirm(stroke,key,point,aim.o);
    }

    confirm(stroke,key,cell,o) {
        const S=this.spells;
        this.spend(stroke.source);
        stroke.visited.add(key);
        if(stroke.first){
            stroke.first=false;
            S.mana-=stroke.cost;
            S.noteInvisibleAction(S._myId());
            S._succeeded(stroke.origin.name);
            this.api.hud('Продолжайте движение рукой · «Стоп», чтобы закончить');
        }
        const p=new Vector3(cell.x,cell.y+.24,cell.z),velocity=p.clone().sub(o).multiplyScalar(2.5);
        S.glow.spawn(o,velocity,BASE_COLORS[cell.material]??0xd5b48c,.17,.45);
        S.flash(p,0xd5b48c,.9,.21);
        S.sound('earth',p,.24);
    }

    stop() {
        const active=!!this.stroke;
        this.stroke=null;
        return active;
    }

    reach(origin,aim) {
        const limit=v=>Math.max(-SPAN,Math.min(SPAN,v));
        if(origin.name===WALL){
            const axisX=origin.shape===PANEL_X,axis=axisX?'z':'x';
            if(Math.abs(aim.d[axis])<.015)return null;
            const t=(origin[axis]-aim.o[axis])/aim.d[axis];
            if(t<=0||t>30)return null;
            const p=aim.o.clone().addScaledVector(aim.d,t);
            return {dx:axisX?limit(Math.round(p.x)-origin.x):0,
                dz:axisX?0:limit(Math.round(p.z)-origin.z),dy:Math.max(0,limit(Math.floor(p.y-origin.y)))};
        }
        if(Math.abs(aim.d.y)<.015)return null;
        const t=(origin.y+.30-aim.o.y)/aim.d.y;
        if(t<=0||t>30)return null;
        const p=aim.o.clone().addScaledVector(aim.d,t);
        return {dx:limit(Math.round(p.x)-origin.x),dz:limit(Math.round(p.z)-origin.z),dy:0};
    }

    next(origin,reach,visited) {
        const {dx,dz,dy}=reach,w=Math.abs(dx),d=Math.abs(dz);
        for(let l=1;l<=w+d+dy;l++)for(let layer=0;layer<=Math.min(dy,l);layer++){
            for(let i=0;i<=Math.min(w,l-layer);i++){
                const j=l-layer-i;
                if(j>d)continue;
                const x=origin.x+i*Math.sign(dx),z=origin.z+j*Math.sign(dz);
                if(!visited.has(keyOf(x,z,layer)))return {x,z,layer};
            }
        }
        return null;
    }

    update(dt) {
        this.clock+=dt;
        if(this.pending&&this.pending.until<=this.clock){this.pending=null;this.stop();}
        const stroke=this.stroke;
        if(!stroke)return;
        const {spells:S}=this;
        if(this.clock>=stroke.end||S.me.dead||S.me.stun||S.me.frozen||!this.available(stroke.source)){
            this.stop();
            return;
        }
        const aim=this.aim();
        stroke.low=aim?0:stroke.low+dt;
        if(stroke.low>.8){this.stop();return;}
        if(!aim||this.pending||this.clock<stroke.at||
            aim.o.distanceToSquared(stroke.startO)<.04**2&&aim.d.dot(stroke.startD)>.9998)return;
        stroke.at=this.clock+.12;
        const {origin}=stroke,reach=this.reach(origin,aim);
        if(!reach)return;
        const next=this.next(origin,reach,stroke.visited);
        if(next)this.add(next.x,next.z,next.layer,aim,reach);
    }

    receive(m,net) {
        const S=this.spells,{api}=this;
        if(net.isClient){
            const request=this.pending;
            if(m.from!=='H'||m.a!=='result'||!request||m.id!==request.stroke.id||m.key!==request.wireKey)return;
            this.pending=null;
            if(m.ok){
                if(request.area)Object.assign(request.stroke.roof,request.area);
                this.confirm(request.stroke,request.key,request.point,api.player().pos.clone().add(new Vector3(0,1.2,0)));
            }
            else{
                request.stroke.visited.add(request.key);
                if(request.stroke.first)this.stop();
            }
            return;
        }
        const peer=api.remotes().get(m.from),p=peer?.target,name=m.name??FLOOR,extended=name!==FLOOR;
        const layer=extended?m.layer:0;
        if(!Object.hasOwn(actionByName,name)||m.a!==actionByName[name]||!p||peer.dead||!materialOK(m.m)||
            ![m.id,m.x,m.z,layer].every(Number.isSafeInteger)||!validVector(m.o)||!validVector(m.d))return;
        const o=new Vector3(...m.o),d=new Vector3(...m.d);
        if(o.distanceToSquared(p)>16||Math.abs(d.lengthSq()-1)>.15)return;
        let remote=peer.buildStroke;
        if(m.first&&(!remote||remote.id<m.id)){
            const origin=this.anchor(o,d.normalize(),m.m,name,m.axisX===true,new Vector3(p.x,p.y,p.z));
            remote=origin?{id:m.id,origin,end:this.clock+14,at:this.clock,roof:name===ROOF?roofStart():null}:null;
            peer.buildStroke=remote;
        }
        let ok=false;
        if(remote?.id===m.id&&remote.end>=this.clock&&m.m===remote.origin.material&&name===remote.origin.name&&this.clock>=remote.at&&
            Math.hypot(p.x-m.x,p.z-m.z)<25){
            const {origin}=remote,x=m.x-origin.x,z=m.z-origin.z;
            const reach=m.first?{dx:0,dz:0,dy:0}:this.reach(origin,{o,d});
            const within=reach&&x>=Math.min(0,reach.dx)&&x<=Math.max(0,reach.dx)&&
                z>=Math.min(0,reach.dz)&&z<=Math.max(0,reach.dz)&&layer>=0&&layer<=reach.dy;
            const area=within&&this.roofArea(remote,reach);
            const cell=within&&this.place(origin,m.x,m.z,m.from,layer,area);
            ok=!!cell&&this.addPanel(remote,cell,area);
            remote.at=this.clock+.08;
        }
        net.sendTo(m.from,{from:'H',t:'opfloor',a:'result',id:m.id,key:extended?keyOf(m.x,m.z,layer):m.x+':'+m.z,ok});
    }
}
