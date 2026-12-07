import { Vector3 } from 'three';
import { BLOCK, BASE_COLORS, isWood } from '../src/world/Terrain.js';
import { SHAPE } from '../src/world/BlockShapes.js';
import { BUILD_SPELLS } from '../src/game/Builder.js';
import { inWard, mayPass } from '../src/game/HouseWards.js';
import { elementK } from '../src/game/HeroElement.js';

const NAME='CreateFloor', LIFE=24*60, SPAN=6;
const MATERIALS=new Set([BLOCK.ICE,BLOCK.COBBLE,BLOCK.STONE,BLOCK.BRICK,BLOCK.SAND]);
const materialOK=m=>Number.isInteger(m)&&(MATERIALS.has(m)||isWood(m));
const validVector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

export class OpushkaFloor {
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

    anchor(o,d,material) {
        const S=this.spells,hit=S._worldHit(o,o.clone().addScaledVector(d,14),0,true);
        if(!hit||!['ground','house','bridge','water'].includes(hit.kind)||hit.kind==='water'&&material!==BLOCK.ICE)return null;
        const x=Math.round(hit.p.x),z=Math.round(hit.p.z);
        const floor=hit.kind==='water'?hit.p.y:this.api.liftFloor(x,z,hit.p.y+.23);
        if(Math.abs(hit.p.y-floor)>.45)return null;
        const y=Math.round(floor*1000)/1000;
        return {x,y,z,material};
    }

    place(anchor,x,z,by) {
        const {api,spells:S}=this,y=anchor.y,material=anchor.material,p=new Vector3(x,y+.16,z),bridge=S.bridge;
        if(Math.abs(x)>617||Math.abs(z)>617||Math.abs(x-anchor.x)>SPAN||Math.abs(z-anchor.z)>SPAN||
            api.wallWorld.blocked(x,p.y,z)||bridge.blocks(x,y+.06,z,.39,.24)||
            S.breakthrough?.blocks(x,y+.06,z,.39,.24))return null;
        for(const ward of S.wards.list.values()){
            if(inWard(ward,p)&&!mayPass(ward,S.wards.keyOf(by))&&!ward.ids?.includes(by))return null;
        }
        const yGround=api.liftFloor(x,z,y+.15);
        const overWater=api.wallWorld.wet(x,y,z);
        const connected=[[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dz])=>bridge.blocks(x+dx,y+.12,z+dz,0,.08));
        if(yGround<y-.34&&!connected&&!(overWater&&material===BLOCK.ICE))return null;
        const cell={x,y,z,material,shape:SHAPE.SLAB,hp:material===BLOCK.ICE?1.2:isWood(material)?2:4,
            until:material===BLOCK.ICE?bridge.clock+LIFE:undefined};
        if(S._targets().some(body=>bridge.occupied(cell,body)))return null;
        return cell;
    }

    cast() {
        const S=this.spells,{api}=this,by=S._myId();
        if(this.pending)return;
        this.stop();
        const source=this.source(),aim=this.aim();
        if(!aim){api.hud('Поднимите руку и покажите, где настелить пол');return;}
        if(!source){api.hud('Возьмите строительный материал или водяной шар');return;}
        const origin=this.anchor(aim.o,aim.d,source.material);
        if(!origin||!this.place(origin,origin.x,origin.z,by)){api.hud('Укажите свободное место на опоре');return;}
        const cost=S.noHarm?0:BUILD_SPELLS[NAME].cost*elementK(api.element(),NAME);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        this.stroke={origin,source,cost,id:++S._seq,end:this.clock+14,at:0,low:0,visited:new Set(),first:true,
            startO:aim.o.clone(),startD:aim.d.clone()};
        this.add(origin.x,origin.z,aim);
    }

    add(x,z,aim) {
        const S=this.spells,net=this.api.net(),stroke=this.stroke,point=this.place(stroke.origin,x,z,S._myId());
        const key=x+':'+z;
        if(!point){stroke.visited.add(key);return;}
        if(net?.isClient){
            this.pending={stroke,key,point,until:this.clock+6};
            net.send({t:'opfloor',a:'ask',id:stroke.id,first:stroke.first,x,z,m:stroke.origin.material,
                o:aim.o.toArray(),d:aim.d.toArray()});
        }else if(S.bridge.placeFloor(point))this.confirm(stroke,key,point,aim.o);
    }

    confirm(stroke,key,cell,o) {
        const S=this.spells;
        this.spend(stroke.source);
        stroke.visited.add(key);
        if(stroke.first){
            stroke.first=false;
            S.mana-=stroke.cost;
            S.noteInvisibleAction(S._myId());
            S._succeeded(NAME);
            this.api.hud('Тяните руку, чтобы продолжить пол · «Стоп», чтобы закончить');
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
        if(Math.abs(aim.d.y)<.015)return null;
        const t=(origin.y+.30-aim.o.y)/aim.d.y;
        if(t<=0||t>30)return null;
        const p=aim.o.clone().addScaledVector(aim.d,t);
        const limit=v=>Math.max(-SPAN,Math.min(SPAN,v));
        return {dx:limit(Math.round(p.x)-origin.x),dz:limit(Math.round(p.z)-origin.z)};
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
        const {dx,dz}=reach;
        for(let l=1;l<=Math.abs(dx)+Math.abs(dz);l++){
            for(let i=0;i<=Math.abs(dx);i++){
                const j=l-i;
                if(j<0||j>Math.abs(dz))continue;
                const x=origin.x+i*Math.sign(dx),z=origin.z+j*Math.sign(dz);
                if(!stroke.visited.has(x+':'+z)){this.add(x,z,aim);return;}
            }
        }
    }

    receive(m,net) {
        const S=this.spells,{api}=this;
        if(net.isClient){
            const request=this.pending;
            if(m.from!=='H'||m.a!=='result'||!request||m.id!==request.stroke.id||m.key!==request.key)return;
            this.pending=null;
            if(m.ok)this.confirm(request.stroke,request.key,request.point,api.player().pos.clone().add(new Vector3(0,1.2,0)));
            else{
                request.stroke.visited.add(request.key);
                if(request.stroke.first)this.stop();
            }
            return;
        }
        const peer=api.remotes().get(m.from),p=peer?.target;
        if(m.a!=='ask'||!p||peer.dead||!materialOK(m.m)||![m.id,m.x,m.z].every(Number.isSafeInteger)||
            !validVector(m.o)||!validVector(m.d))return;
        const o=new Vector3(...m.o),d=new Vector3(...m.d);
        if(o.distanceToSquared(p)>16||Math.abs(d.lengthSq()-1)>.15)return;
        let remote=peer.floorStroke;
        if(m.first&&(!remote||remote.id<m.id)){
            const origin=this.anchor(o,d.normalize(),m.m);
            remote=origin?{id:m.id,origin,end:this.clock+14,at:this.clock}:null;
            peer.floorStroke=remote;
        }
        let ok=false;
        if(remote?.id===m.id&&remote.end>=this.clock&&m.m===remote.origin.material&&this.clock>=remote.at&&
            Math.hypot(p.x-m.x,p.z-m.z)<25){
            const {origin}=remote,x=m.x-origin.x,z=m.z-origin.z;
            const reach=m.first?{dx:0,dz:0}:this.reach(origin,{o,d});
            const within=reach&&x>=Math.min(0,reach.dx)&&x<=Math.max(0,reach.dx)&&
                z>=Math.min(0,reach.dz)&&z<=Math.max(0,reach.dz);
            const cell=within&&this.place(origin,m.x,m.z,m.from);
            ok=!!cell&&S.bridge.placeFloor(cell);
            remote.at=this.clock+.08;
        }
        net.sendTo(m.from,{from:'H',t:'opfloor',a:'result',id:m.id,key:m.x+':'+m.z,ok});
    }
}
