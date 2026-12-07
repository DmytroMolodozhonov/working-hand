import { Vector3 } from 'three';
import { BED_RECIPE, checkRecipe } from '../src/game/BedRules.js';
import { stockOf, stockTake } from '../src/game/Stock.js';
import { isWood } from '../src/world/Terrain.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';

const NAME='CreateBed';
const KINDS=['logs','wool'];
const vec=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const itemKind=item=>item.kind==='wool'?'wool':
    item.kind==='logs'||item.kind==='res'&&!item.endless&&isWood(item.block)?'logs':null;

export class OpushkaBeds {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.built=new Map();
        this.nextId=0;
        this.pending=null;
    }

    spot(o,d) {
        const hit=this.spells._worldHit(o,o.clone().addScaledVector(d,16),0,true);
        if(!hit)return null;
        if(hit.kind==='ground'&&hit.n.y>.6||hit.kind==='house'&&['floor','slab'].includes(hit.part?.material))return hit.p;
        return null;
    }

    placement(at,yaw) {
        const {api}=this,world=api.village();
        const {x,z}=at,y=api.liftFloor(x,z,at.y+.22),c=Math.cos(yaw),s=Math.sin(yaw);
        if(Math.abs(y-at.y)>.4||Math.abs(x)>612||Math.abs(z)>612)return null;
        for(const [u,v] of [[0,0],[-.43,-.89],[.43,-.89],[-.43,.89],[.43,.89]]){
            const a=x+u*c+v*s,b=z+v*c-u*s;
            if(y<.05&&api.waterAt(a,b)||Math.abs(api.liftFloor(a,b,y+.17)-y)>.24||world.solidAt(a,y,b,.12))return null;
            if(api.trees(new Vector3(a,y,b)).some(t=>Math.hypot(t.x-a,t.z-b)<t.r+.12&&y>=t.y-.24&&y<t.y+t.h))return null;
        }
        return {x,y,z,yaw};
    }

    recipe(at) {
        const piles=[];
        const remaining={...BED_RECIPE};
        for(const entry of this.api.loose()){
            const kind=itemKind(entry.item),p=entry.model.position;
            if(!kind||!remaining[kind]||entry.onTake||Math.hypot(p.x-at.x,p.z-at.z)>3||Math.abs(p.y-at.y)>3)continue;
            const count=Math.min(remaining[kind],entry.item.count||1);
            remaining[kind]-=count;
            piles.push({entry,count});
        }
        const inventory=this.spells.house.inventory(),carried=stockOf(inventory);
        const report=checkRecipe(KINDS.map(kind=>({kind,count:carried[kind]+BED_RECIPE[kind]-remaining[kind]})).filter(item=>item.count));
        return {
            report,
            spend:()=>{
                if(!stockTake(inventory,remaining))return false;
                for(const {entry,count} of piles){
                    entry.item.count=(entry.item.count||1)-count;
                    if(entry.item.count<=0)this.api.discardLoose(entry);
                }
                return true;
            },
        };
    }

    cast() {
        const S=this.spells,{api}=this,net=api.net();
        if(this.pending)return;
        const hand=!api.wandHeld()&&api.armsLive()?
            S.waterGrip(api.armRaised(api.wandHand())?api.wandHand():api.wandHand()==='L'?'R':'L'):null;
        const {o,d}=hand?{o:hand.p,d:hand.d}:S.aim(false);
        const at=this.spot(o,d),yaw=api.player().faceYaw||0;
        const place=at&&this.placement(at,yaw);
        if(!place||this.reserved(place)){api.hud('Покажите на ровное свободное место в пределах 16 м');return;}
        const cost=S.noHarm?0:SPELL_COST[NAME]*elementK(api.element(),NAME);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        const recipe=S.noHarm?null:this.recipe(place);
        if(recipe&&!recipe.report.ok){api.hud(recipe.report.message);return;}
        if(net?.isClient){
            const token=++S._seq;
            this.pending={token,cost,until:this.spells.house.clock+8,spent:false};
            net.send({t:'opbed',a:'ask',token,o:o.toArray(),d:d.toArray(),yaw});
            return;
        }
        if(recipe&&!recipe.spend())return;
        S.mana-=cost;
        this.create(place,S._myId());
    }

    update() {
        if(this.pending&&this.spells.house.clock>=this.pending.until)this.pending=null;
    }

    create(place,owner,token) {
        const rec={...place,owner,id:--this.nextId};
        this.mount(rec);
        this.effect(rec);
        this.api.net()?.send({t:'opbed',a:'create',rec,token});
    }

    mount(rec,state) {
        if(!Number.isSafeInteger(rec?.id)||rec.id>=0||this.built.has(rec.id)||
            ![rec.x,rec.y,rec.z,rec.yaw].every(Number.isFinite))return false;
        const town=this.api.village().addPlayerBed(rec,state);
        this.built.set(rec.id,{rec,town});
        this.nextId=Math.min(this.nextId,rec.id);
        return true;
    }

    effect(rec) {
        const S=this.spells,p=new Vector3(rec.x,rec.y+.41,rec.z);
        S.flash(p,0xfbe6b5,2.6,.42);
        S.sound('cast',p,.5);
        if(rec.owner===S._myId()){
            S.noteInvisibleAction(rec.owner);
            S._succeeded(NAME);
            this.api.hud('Кровать готова');
        }
    }

    receive(m,net) {
        const S=this.spells,{api}=this,{token}=m;
        if(net.isClient){
            if(m.from!=='H')return;
            if(m.a==='record'){this.mount(m.rec,m.state);return;}
            if(m.a==='create'&&this.mount(m.rec)){
                if(this.pending?.token===token&&m.rec.owner===S._myId())this.pending=null;
                this.effect(m.rec);
                return;
            }
            const pending=this.pending;
            if(!pending||pending.token!==token)return;
            if(m.a==='deny'){
                this.pending=null;
                api.hud('Место для кровати занято');
            }
            if(m.a==='check'&&vec(m.p)&&!pending.spent){
                const recipe=S.noHarm?null:this.recipe(new Vector3(...m.p));
                if(S.me.dead||S.mana<pending.cost||recipe&&!recipe.report.ok||recipe&&!recipe.spend()){
                    this.pending=null;
                    net.send({t:'opbed',a:'cancel',token});
                    api.hud(recipe?.report.message||'Не удалось создать кровать');
                    return;
                }
                pending.spent=true;
                S.mana-=pending.cost;
                net.send({t:'opbed',a:'accept',token});
            }
            return;
        }
        const peer=api.remotes().get(m.from);
        if(!peer||!Number.isSafeInteger(token))return;
        if(m.a==='cancel'||m.a==='accept'){
            const request=peer.bedRequest;
            if(request?.token!==token)return;
            peer.bedRequest=null;
            if(m.a==='accept')this.create(request.place,m.from,token);
            return;
        }
        if(m.a!=='ask')return;
        const p=peer.target;
        if(p&&!peer.dead&&vec(m.o)&&vec(m.d)&&Number.isFinite(m.yaw)&&
            (!peer.bedRequest||peer.bedRequest.until<=S.house.clock)){
            const o=new Vector3(...m.o),d=new Vector3(...m.d);
            if(o.distanceToSquared(p)<16&&Math.abs(d.lengthSq()-1)<.15){
                const at=this.spot(o,d.normalize()),place=at&&this.placement(at,m.yaw);
                if(place&&!this.reserved(place)){
                    peer.bedRequest={token,place,until:S.house.clock+8};
                    net.sendTo(m.from,{from:'H',t:'opbed',a:'check',token,p:[place.x,place.y,place.z]});
                    return;
                }
            }
        }
        net.sendTo(m.from,{from:'H',t:'opbed',a:'deny',token});
    }

    reserved(place) {
        for(const peer of this.api.remotes().values()){
            const request=peer.bedRequest;
            if(request&&request.until>this.spells.house.clock&&Math.abs(request.place.y-place.y)<1&&
                Math.hypot(request.place.x-place.x,request.place.z-place.z)<2.3)return true;
        }
        return false;
    }

    bedInRoom(id,room) {
        const home=this.built.get(id)?.town.homes[0],bed=home?.beds[0],house=room?.home;
        if(!bed||!house||house.ruined||bed.parts.every(part=>part.broken))return null;
        const dx=home.x-house.x,dz=home.z-house.z,c=Math.cos(house.yaw),s=Math.sin(house.yaw);
        if(Math.abs(c*dx-s*dz)>house.width*.5||Math.abs(s*dx+c*dz)>house.depth*.5||
            Math.abs(home.y-house.y)>.65)return null;
        return {bed,home,id};
    }

    nearest(room,pos) {
        for(const id of this.built.keys()){
            const spot=this.bedInRoom(id,room);
            if(spot&&spot.bed.stand.distanceToSquared(pos)<1.65**2)return spot;
        }
        return null;
    }

    snapshot() { return [...this.built.values()].map(({rec})=>rec); }

    restore(records,states) {
        for(const rec of records||[])this.mount(rec,states?.[rec.id]);
    }

    sync(id,net) {
        for(const {rec,town} of this.built.values())
            net.sendTo(id,{from:'H',t:'opbed',a:'record',rec,state:town.snapshot()});
    }
}
