import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { BLOCK, BASE_COLORS, isWood } from '../src/world/Terrain.js';
import { BUILD_SPELLS } from '../src/game/Builder.js';
import { elementK } from '../src/game/HeroElement.js';
import { inWard, mayPass } from '../src/game/HouseWards.js';

const NAME='CreateDoor', WOOD=12, FIRST_ID=100000000, MAX_SWING=1.43;
const vec=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const V3=Vector3;

export class OpushkaDoors {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.clock=0;
        this.built=new Map();
        this.nextId=FIRST_ID;
    }

    material() {
        const inv=this.api.inventory();
        for(const side of [inv.off,inv.main]){
            const item=inv.held[side]?.item;
            if(item?.kind==='logs')return {item,side,block:BLOCK.PLANKS};
            if((item?.kind==='res'||item?.kind==='blocks')&&isWood(item.block))return {item,side,block:item.block};
        }
        return this.spells.noHarm?{block:BLOCK.PLANKS}:null;
    }

    hasWood(source) {
        return this.spells.noHarm||this.api.inventory().held[source.side]?.item===source.item&&source.item?.count>=WOOD;
    }

    spend(source) {
        if(this.spells.noHarm)return;
        const inv=this.api.inventory(),item=source.item;
        item.count-=WOOD;
        if(item.count<=0){
            if(inv.held[source.side]?.item===item)inv.release(source.side);
            const slot=inv.slots.indexOf(item);
            if(slot>=0)inv.slots[slot]=null;
            const loose=inv.loose.find(entry=>entry.item===item);
            if(loose)inv.discardLoose(loose);
        }
        inv._render();
    }

    preview(block) {
        const model=new Group();
        const wood=new MeshStandardMaterial({color:BASE_COLORS[block]??0x9a6e43,transparent:true,roughness:.8});
        const frame=new MeshStandardMaterial({color:0x69492f,transparent:true,roughness:.82});
        const bolt=new MeshStandardMaterial({color:0xc99a50,transparent:true,metalness:.55,roughness:.34});
        const piece=(material,x,y,z,w,h,d)=>{
            const mesh=new Mesh(new BoxGeometry(w,h,d),material);
            mesh.position.set(x,y,z);
            model.add(mesh);
        };
        piece(wood,0,1.09,0,1.52,2.09,.102);
        for(const x of [-.84,.84])piece(frame,x,1.12,0,.12,2.24,.22);
        piece(frame,0,2.24,0,1.80,.12,.24);
        for(const y of [.43,1.76])piece(frame,0,y,.064,1.43,.09,.054);
        piece(bolt,.62,1,.095,.094,.094,.063);
        return model;
    }

    cast() {
        const S=this.spells,{api}=this,source=this.material();
        if(this.making||this.pending||this.carry)return;
        if(!source||!this.hasWood(source)){api.hud('Возьмите в руку 12 единиц древесины');return;}
        const cost=S.noHarm?0:BUILD_SPELLS[NAME].cost*elementK(api.element(),NAME);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        S.builder.stop();
        const model=this.preview(source.block);
        api.scene.add(model);
        this.making={model,source,scale:.12};
        S.mana-=cost;
        S.noteInvisibleAction(S._myId());
        S._succeeded(NAME);
        this.showPreview(.25);
        api.hud('Вытяните руку, укажите место и скажите «Stand»');
    }

    stop() {
        if(this.pending&&!this.pending.spent){
            this.api.net()?.send({t:'opdoor',a:'cancel',token:this.pending.token});
            this.pending=null;
        }
        if(!this.making)return false;
        this.disposePreview(this.making.model);
        this.making=null;
        return true;
    }

    placement(o,d,yaw,by) {
        const S=this.spells,hit=S._worldHit(o,o.clone().addScaledVector(d,8),0,true);
        if(!hit||hit.kind!=='ground'&&hit.kind!=='bridge'&&!(hit.kind==='house'&&['floor','slab'].includes(hit.part?.material)))return null;
        const {x,z}=hit.p,y=this.api.liftFloor(x,z,hit.p.y+.20);
        return Math.abs(y-hit.p.y)<.4?this.clear({x,y,z,yaw},by):null;
    }

    clear(place,by,except=null) {
        const S=this.spells,{api}=this,{x,y,z,yaw}=place;
        if(Math.abs(x)>612||Math.abs(z)>612)return null;
        const c=Math.cos(yaw),s=Math.sin(yaw);
        for(const actor of S._targets()){
            const feet=actor.base||actor.pg?.pos||actor.c;
            if(!feet||feet.y>=y+2.28||feet.y+(actor.h||.82)<=y)continue;
            const dx=feet.x-x,dz=feet.z-z,r=actor.r||.28;
            if(Math.abs(dx*c-dz*s)<.90+r&&Math.abs(dx*s+dz*c)<.12+r)return null;
        }
        for(const stride of [-.78,0,.78]){
            const px=x+stride*c,pz=z-stride*s,p=new V3(px,y+.1,pz);
            const floor=api.liftFloor(px,pz,y+.2);
            if(Math.abs(floor-y)>.32||api.wallWorld.wet(px,y,pz)||
                api.solid(px,y+.18,pz)>.05||api.wallWorld.blocked(px,y+.85,pz)||
                S.bridge.blocks(px,y+.04,pz,.09,2.2)||S.breakthrough.blocks(px,y+.04,pz,.09,2.2))return null;
            if(api.village().active.some(t=>t!==except&&t.solidAt(px,y,pz,.10)))return null;
            for(const ward of S.wards.list.values()){
                if(inWard(ward,p)&&!mayPass(ward,S.wards.keyOf(by))&&!ward.ids?.includes(by))return null;
            }
        }
        return place;
    }

    showPreview(dt) {
        const m=this.making,S=this.spells,{api}=this,aim=S.builder.aim();
        if(!aim){m.model.visible=false;return;}
        const P=api.player(),yaw=P.faceYaw||0,place=this.placement(aim.o,aim.d,yaw,S._myId());
        const hand=api.wandHand(),shoulder=api.rig()?.B?.['ua'+hand]?.getWorldPosition(new V3())||P.pos.clone().add(new V3(0,1.32,0));
        const reach=api.armsLive()?clamp((aim.o.distanceTo(shoulder)-.24)/.38,.12,1):1;
        m.scale+=(reach-m.scale)*Math.min(1,dt*5);
        const showAtPlace=place&&m.scale>.72;
        m.model.visible=true;
        m.model.rotation.y=yaw;
        if(showAtPlace)m.model.position.set(place.x,place.y,place.z);
        else m.model.position.copy(aim.o).add(new V3(0,.08,0));
        m.model.scale.setScalar(showAtPlace?1:m.scale*.36);
        for(const mesh of m.model.children)mesh.material.opacity=showAtPlace?.58:.95;
    }

    stand() {
        const m=this.making,{api,spells:S}=this;
        if(!m)return false;
        if(this.pending)return true;
        const aim=S.builder.aim(),yaw=api.player().faceYaw||0;
        const place=aim&&this.placement(aim.o,aim.d,yaw,S._myId());
        if(!place||this.reserved(place)){api.hud('Укажите ровное свободное место в пределах 8 м');return true;}
        if(!this.hasWood(m.source)){this.stop();api.hud('Не хватает древесины');return true;}
        const net=api.net();
        if(net?.isClient){
            const token=++S._seq;
            this.pending={token,until:this.clock+7,source:m.source};
            net.send({t:'opdoor',a:'ask',token,o:aim.o.toArray(),d:aim.d.toArray(),yaw,block:m.source.block});
        }else{
            this.spend(m.source);
            this.stop();
            this.create(place,m.source.block,S._myId());
        }
        return true;
    }

    create(place,block,by,token) {
        const rec={...place,block,by,id:++this.nextId};
        this.mount(rec);
        this.api.net()?.send({t:'opdoor',a:'create',rec,token});
        this.effect(rec);
    }

    mount(rec,state) {
        if(!Number.isSafeInteger(rec?.id)||rec.id<=FIRST_ID||this.built.has(rec.id)||
            ![rec.x,rec.y,rec.z,rec.yaw].every(Number.isFinite)||!isWood(rec.block))return false;
        const town=this.api.village().addPlayerDoor(rec,state),door=town.doors[0];
        this.nextId=Math.max(this.nextId,rec.id);
        this.built.set(rec.id,{rec,town,door});
        return true;
    }

    effect(rec) {
        const S=this.spells,p=new V3(rec.x,rec.y+1.04,rec.z);
        S.flash(p,0xffdd96,2.1,.38);
        S.sound('earth',p,.43);
        if(rec.by===S._myId())this.api.hud('Дверь стоит · возьмитесь за ручку');
    }

    touch(hand,point) {
        const {api}=this,net=api.net();
        for(const entry of this.built.values()){
            const {rec,door,town}=entry,handle=door.handle.getWorldPosition(new V3());
            if(door.part.broken||entry.flight||handle.distanceToSquared(point)>.32**2)continue;
            if(door.locked)return true;
            if(api.armsLive()){
                this.grab={entry,hand,at:0};
            }else if(net?.isClient){
                net.send({t:'opdoor',a:'turn-ask',id:rec.id,p:point.toArray()});
            }else if(town.toggleDoor(door,point))this.sendAngle(entry);
            return true;
        }
        return false;
    }

    sendAngle({rec,door}) {
        this.api.net()?.send({t:'opdoor',a:'angle',id:rec.id,angle:door.goal});
    }

    setAngle(entry,angle) {
        const {door}=entry;
        if(entry.flight||door.locked||door.part.broken||!Number.isFinite(angle))return false;
        door.goal=clamp(angle,-MAX_SWING,MAX_SWING);
        return true;
    }

    updateGrip() {
        const {entry,hand}=this.grab,S=this.spells,{api}=this,{door}=entry;
        const grip=S.waterGrip(hand),curl=api.rig()?.arms?.dirs?.[hand]?.curl;
        if(!grip||grip.open||curl&&[0,3,6,9].reduce((sum,i)=>sum+curl[i],0)*.25<.32||
            grip.p.distanceToSquared(door.handle.getWorldPosition(new V3()))>.78**2||door.locked||door.part.broken){
            this.grab=null;
            return;
        }
        const offset=grip.p.clone().sub(door.part.mesh.position).applyAxisAngle(new V3(0,1,0),-door.yaw);
        const angle=Math.atan2(-offset.z,Math.max(.05,offset.x));
        if(!this.setAngle(entry,angle)||this.clock<this.grab.at)return;
        this.grab.at=this.clock+.07;
        const net=api.net();
        if(net?.isClient)net.send({t:'opdoor',a:'turn-ask',id:entry.rec.id,p:grip.p.toArray(),angle});
        else this.sendAngle(entry);
    }

    reserved(place) {
        for(const peer of this.api.remotes().values()){
            const proposed=peer.makingDoor;
            if(proposed&&proposed.until>this.clock&&Math.abs(proposed.place.y-place.y)<1&&
                Math.hypot(proposed.place.x-place.x,proposed.place.z-place.z)<1.7)return true;
        }
        return false;
    }

    target(o,d) {
        const end=o.clone().addScaledVector(d,12),hit=this.spells._worldHit(o,end,0);
        const direct=this.built.get(hit?.town?.id);
        if(direct&&!direct.door.part.broken&&!direct.flight)return {entry:direct,hit};
        let closest=hit?o.distanceTo(hit.p):12,target=null;
        for(const entry of this.built.values()){
            if(entry.door.part.broken||entry.flight)continue;
            const point=entry.door.handle.getWorldPosition(new V3()),offset=point.clone().sub(o);
            const along=offset.dot(d);
            if(along<=0||along>=closest||offset.addScaledVector(d,-along).lengthSq()>.17**2)continue;
            closest=along;
            target={entry,hit:{p:point}};
        }
        return target;
    }

    tryLift(o,d,cost) {
        if(this.carry)return this.land(false);
        if(this.liftPending)return true;
        const target=this.target(o,d);
        if(!target)return false;
        const S=this.spells,net=this.api.net(),{entry,hit}=target;
        if(net?.isClient){
            const token=++S._seq;
            this.liftPending={token,cost,until:this.clock+5};
            net.send({t:'opdoor',a:'lift-ask',token,o:o.toArray(),d:d.toArray()});
        }else{
            this.payLift(cost,o);
            this.beginFlight(entry,S._myId(),o.distanceTo(hit.p));
            net?.send({t:'opdoor',a:'lift',by:S._myId(),id:entry.rec.id,r:entry.flight.range});
        }
        return true;
    }

    payLift(cost,o) {
        const S=this.spells;
        if(!S.noHarm)S.mana=Math.max(0,S.mana-cost);
        S._succeeded('Levitation');
        S.sound('cast',o,.5);
    }

    beginFlight(entry,by,range) {
        if(entry.flight)return false;
        const {town,rec}=entry,home=town.homes[0],model=this.preview(rec.block);
        model.rotation.y=home.yaw;
        model.position.set(home.x,home.y,home.z);
        for(const mesh of model.children)mesh.material.opacity=.85;
        this.api.scene.add(model);
        entry.flight={by,model,range:clamp(range,1.5,10),state:town.snapshot(),next:0};
        for(const part of town.parts){
            if(part.broken)continue;
            part.massHold=true;
            part.mesh.visible=false;
        }
        if(by===this.spells._myId()){
            this.carry=entry;
            this.api.hud('Переместите дверь и скажите «Stand»');
        }
        return true;
    }

    disposePreview(model) {
        const materials=new Set();
        model.removeFromParent();
        for(const mesh of model.children){
            mesh.geometry.dispose();
            materials.add(mesh.material);
        }
        for(const material of materials)material.dispose();
    }

    land(reset) {
        const entry=this.carry;
        if(!entry)return false;
        const {flight,town}=entry,home=town.homes[0],P=flight.model.position;
        const aim=this.spells.builder.aim(),ground=this.api.liftFloor(P.x,P.z,P.y+.15);
        const target=reset?new V3(home.x,home.y,home.z):new V3(P.x,ground,P.z);
        const place=reset||aim&&this.clear({x:target.x,y:target.y,z:target.z,yaw:home.yaw},this.spells._myId(),town);
        if(!place){this.api.hud('Подведите дверь к свободному месту на земле');return true;}
        const net=this.api.net();
        if(net?.isClient){
            net.send({t:'opdoor',a:'land-ask',id:entry.rec.id,p:target.toArray(),reset});
        }else this.finishFlight(entry,target,true);
        return true;
    }

    finishFlight(entry,point,share=false) {
        if(!entry.flight)return;
        const {town,rec,flight}=entry,home=town.homes[0],delta=point.clone().sub(new V3(home.x,home.y,home.z));
        const moved=delta.lengthSq()>1e-8;
        this.disposePreview(flight.model);
        for(const part of town.parts){
            if(part.broken)continue;
            delete part.massHold;
            part.mesh.visible=true;
            if(moved)town.moveLiftedPart(part,delta);
        }
        if(moved){
            town.moveLiftedHome(home,delta);
            town.makeIndex();
        }
        if(this.carry===entry)this.carry=null;
        entry.flight=null;
        if(share)this.api.net()?.send({t:'opdoor',a:'land',id:rec.id,p:point.toArray()});
    }

    updateFlight(dt) {
        const entry=this.carry,{api}=this,net=api.net();
        if(entry){
            if(this.spells.me.dead){
                this.land(true);
                return;
            }
            const aim=this.spells.builder.aim(),{flight}=entry;
            if(aim){
                const p=aim.o.clone().addScaledVector(aim.d,flight.range);
                const obstacle=this.spells._worldHit(aim.o,p,0);
                if(obstacle)p.copy(obstacle.p).addScaledVector(aim.d,-.25);
                p.y-=.88;
                p.y=Math.max(p.y,api.liftFloor(p.x,p.z,p.y+.30));
                flight.model.position.lerp(p,Math.min(1,dt*9));
                if(this.clock>=flight.next){
                    flight.next=this.clock+.085;
                    net?.send({t:'opdoor',a:net.isClient?'move-ask':'move',id:entry.rec.id,p:flight.model.position.toArray()});
                }
            }
        }
        if(!net?.isClient)for(const other of this.built.values()){
            if(!other.flight||other===this.carry||api.remotes().has(other.flight.by))continue;
            const {x,y,z}=other.town.homes[0];
            this.finishFlight(other,new V3(x,y,z),true);
        }
    }

    townState(town) { return this.built.get(town.id)?.flight?.state; }

    update(dt) {
        this.clock+=dt;
        if(this.pending&&this.clock>=this.pending.until)this.pending=null;
        if(this.making){
            if(this.spells.me.dead||!this.pending&&!this.hasWood(this.making.source))this.stop();
            else this.showPreview(dt);
        }
        if(this.grab)this.updateGrip();
        if(this.liftPending&&this.clock>=this.liftPending.until)this.liftPending=null;
        this.updateFlight(dt);
    }

    snapshot() { return [...this.built.values()].map(entry=>entry.rec); }

    restore(records,states) {
        for(const rec of records||[])this.mount(rec,states?.[rec.id]);
    }

    sync(id,net) {
        for(const {rec,town,flight} of this.built.values()){
            net.sendTo(id,{from:'H',t:'opdoor',a:'record',rec,state:flight?.state||town.snapshot()});
            if(!flight)continue;
            net.sendTo(id,{from:'H',t:'opdoor',a:'lift',by:flight.by,id:rec.id,r:flight.range});
            net.sendTo(id,{from:'H',t:'opdoor',a:'move',id:rec.id,p:flight.model.position.toArray()});
        }
    }

    receive(m,net) {
        const S=this.spells,{api}=this,entry=this.built.get(m.id);
        if(net.isClient){
            if(m.from!=='H')return;
            if(m.a==='record')this.mount(m.rec,m.state);
            else if(m.a==='lift'&&entry&&this.beginFlight(entry,m.by,m.r)){
                if(m.by===S._myId()&&this.liftPending?.token===m.token){
                    this.payLift(this.liftPending.cost,api.player().pos);
                    this.liftPending=null;
                }
            }else if(m.a==='move'&&entry?.flight&&this.carry!==entry&&vec(m.p)){
                entry.flight.model.position.fromArray(m.p);
            }else if(m.a==='land'&&entry&&vec(m.p))this.finishFlight(entry,new V3(...m.p));
            else if(m.a==='angle'&&entry)this.setAngle(entry,m.angle);
            else if(m.a==='create'&&this.mount(m.rec)){
                if(m.rec.by===S._myId()&&this.pending?.token===m.token){this.pending=null;this.stop();}
                this.effect(m.rec);
            }else if(this.pending?.token===m.token){
                if(m.a==='deny'){this.pending=null;api.hud('Дверь здесь не поместится');}
                if(m.a==='confirm'&&!this.pending.spent){
                    if(!this.hasWood(this.pending.source)){
                        net.send({t:'opdoor',a:'cancel',token:m.token});
                        this.pending=null;
                        this.stop();
                    }else{
                        this.pending.spent=true;
                        this.spend(this.pending.source);
                        net.send({t:'opdoor',a:'accept',token:m.token});
                    }
                }
            }
            return;
        }
        const peer=api.remotes().get(m.from),p=peer?.target;
        if(!p||peer.dead)return;
        if(m.a==='lift-ask'&&Number.isSafeInteger(m.token)&&vec(m.o)&&vec(m.d)){
            const o=new V3(...m.o),d=new V3(...m.d);
            const target=o.distanceToSquared(p)<16&&Math.abs(d.lengthSq()-1)<.15&&this.target(o,d.normalize());
            if(!target||[...this.built.values()].some(other=>other.flight?.by===m.from))return;
            const r=o.distanceTo(target.hit.p);
            if(this.beginFlight(target.entry,m.from,r))net.send({t:'opdoor',a:'lift',by:m.from,id:target.entry.rec.id,r,token:m.token});
            return;
        }
        if((m.a==='move-ask'||m.a==='land-ask')&&entry?.flight?.by===m.from&&vec(m.p)){
            const point=new V3(...m.p),home=entry.town.homes[0];
            if(m.a==='land-ask'&&m.reset){
                this.finishFlight(entry,new V3(home.x,home.y,home.z),true);
            }else if(point.distanceToSquared(p)<14**2){
                if(m.a==='move-ask'){
                    entry.flight.model.position.copy(point);
                    net.send({t:'opdoor',a:'move',id:m.id,p:m.p});
                }else if(this.clear({...point,yaw:home.yaw},m.from,entry.town)){
                    this.finishFlight(entry,point,true);
                }
            }
            return;
        }
        if(m.a==='turn-ask'&&entry&&vec(m.p)){
            const point=new V3(...m.p),handle=entry.door.handle.getWorldPosition(new V3());
            if(point.distanceToSquared(p)<8&&handle.distanceToSquared(point)<.84**2&&
                (Number.isFinite(m.angle)?this.setAngle(entry,m.angle):entry.town.toggleDoor(entry.door,point)))this.sendAngle(entry);
            return;
        }
        if(!Number.isSafeInteger(m.token))return;
        if(m.a==='accept'||m.a==='cancel'){
            const proposal=peer.makingDoor;
            if(proposal?.token!==m.token)return;
            peer.makingDoor=null;
            if(m.a==='accept')this.create(proposal.place,proposal.block,m.from,m.token);
            return;
        }
        if(m.a!=='ask'||!vec(m.o)||!vec(m.d)||!Number.isFinite(m.yaw)||!isWood(m.block))return;
        const o=new V3(...m.o),d=new V3(...m.d);
        const target=o.distanceToSquared(p)<16&&Math.abs(d.lengthSq()-1)<.15&&this.placement(o,d.normalize(),m.yaw,m.from);
        const place=target&&!this.reserved(target)?target:null;
        if(place)peer.makingDoor={place,block:m.block,token:m.token,until:this.clock+7};
        net.sendTo(m.from,{from:'H',t:'opdoor',a:place?'confirm':'deny',token:m.token});
    }
}
