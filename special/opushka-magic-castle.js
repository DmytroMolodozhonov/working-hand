import { Vector3 } from 'three';
import { BLOCK, BASE_COLORS } from '../src/world/Terrain.js';
import { CASTLE } from '../src/world/MagicCastle.js';
import { castleProblem, stoneAround } from '../src/game/CastleMagic.js';
import { inWard, mayPass } from '../src/game/HouseWards.js';
import { HOUSE_MAGIC } from '../src/game/HouseMagic.js';
import { elementK } from '../src/game/HeroElement.js';

const NAME='CreateCastle', ID_START=300000000, V3=Vector3;
const vec=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));

export class OpushkaMagicCastle {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.records=new Map();
        this.nextId=ID_START;
        this.clock=0;
    }

    surveyed(x,z,yaw,owner,free) {
        const {api,spells:S}=this;
        if(Math.abs(x)>586||Math.abs(z)>586)return null;
        const c=Math.cos(yaw),s=Math.sin(yaw),heights=[];
        for(let a=-30;a<=30;a+=6)for(let b=-30;b<=30;b+=6){
            const px=x+a*c+b*s,pz=z+b*c-a*s;
            if(api.waterAt(px,pz)&&api.groundH(px,pz)<.05)return null;
            heights.push(api.groundH(px,pz));
        }
        heights.sort((a,b)=>a-b);
        const y=heights[Math.floor(heights.length*.5)];
        if(!free){
            if(heights[0]<y-16||heights.at(-1)>y+24)return null;
            if(api.village().homes.some(h=>Math.hypot(h.x-x,h.z-z)<41+Math.min(34,Math.max(h.width||0,h.depth||0)*.52)))return null;
            for(const ward of S.wards.list.values()){
                if(inWard(ward,new V3(x,y+1,z),32)&&!mayPass(ward,S.wards.keyOf(owner))&&!ward.ids?.includes(owner))return null;
            }
            const src={topLayer:(x,z)=>Math.floor(api.groundH(x,z)),
                get:(x,y,z)=>api.solid(x,y,z)>.035?api.wallWorld.material(x,y,z):BLOCK.AIR};
            if(castleProblem({mana:Infinity,free,stone:stoneAround(src,x,z)}))return null;
        }
        if([...this.records.values()].some(({rec})=>Math.hypot(rec.x-x,rec.z-z)<70))return null;
        return {x,y,z,yaw,owner,progress:0,store:[],extraStores:[[]]};
    }

    plan(p,d,yaw,owner,free) {
        const axis=new V3(d.x,0,d.z);
        if(axis.lengthSq()<.09)axis.set(-Math.sin(yaw),0,-Math.cos(yaw));
        axis.normalize();
        const ahead=p.clone().addScaledVector(axis,CASTLE.AHEAD),side=new V3(-axis.z,0,axis.x);
        const turn=Math.round(Math.atan2(-axis.x,-axis.z)/(Math.PI*.5))*Math.PI*.5;
        for(const [along,across] of [[0,0],[8,0],[0,11],[0,-11],[13,11],[13,-11],[20,0],[-6,0]]){
            const point=ahead.clone().addScaledVector(axis,along).addScaledVector(side,across);
            const rec=this.surveyed(Math.round(point.x),Math.round(point.z),turn,owner,free);
            if(rec)return rec;
        }
        return null;
    }

    cast() {
        const S=this.spells,{api}=this,P=api.player(),net=api.net(),free=S.noHarm;
        if(this.job||this.pending||S.house.job||S.house.pending){api.hud('Дождитесь окончания строительства');return;}
        if(!free&&!api.wandHeld()){api.hud('Возьмите палочку');return;}
        if(api.armRaised(api.wandHand())===false){api.hud('Поднимите руку и укажите место');return;}
        const cost=free?0:CASTLE.MANA*elementK(api.element(),NAME);
        if(S.mana<cost){api.hud('Для замка нужно '+cost+' маны');return;}
        const aim=S.builder.aim();
        if(!aim)return;
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost,until:this.clock+8};
            net.send({t:'opmagiccastle',a:'ask',id,d:aim.d.toArray(),yaw:P.yaw});
            return;
        }
        const rec=this.plan(P.pos,aim.d,P.yaw,S._myId(),free);
        if(!rec){api.hud('Нужно свободное сухое место с камнем под землёй');return;}
        this.start(rec,id,cost);
    }

    start(rec,id,cost) {
        rec.id=++this.nextId;
        this.attach(rec,id,0,cost);
        this.api.net()?.send({t:'opmagiccastle',a:'start',rec,id,age:0});
        const town=this.job.record.town;
        for(const tr of this.api.aliveTrees(rec.x,rec.z,39)){
            const intersects=[...town.candidates(tr.x-.24,tr.x+.24,tr.z-.24,tr.z+.24)].some(part=>
                part.solid&&part.bounds.min.y<tr.y+3&&part.bounds.max.y>tr.y+.26&&
                town.inFootprint(part,tr.x,tr.z,.26)&&tr.x>=part.bounds.min.x-.24&&tr.x<=part.bounds.max.x+.24&&
                tr.z>=part.bounds.min.z-.24&&tr.z<=part.bounds.max.z+.24);
            if(!intersects)continue;
            this.api.houseTakeTree(tr.i);
            this.api.net()?.send({t:'opmagiccastle',a:'tree',i:tr.i,id:rec.id});
        }
    }

    attach(rec,id,age,cost) {
        if(this.job||!this.valid(rec))return;
        const S=this.spells,record=this.mount(rec),local=rec.owner===S._myId();
        this.job={record,id,age,lastHold:this.clock,next:0,hp:local?S.me.hp:null,noWand:0,local,
            rocks:this.api.castleRocks(rec.x,rec.z,CASTLE.STONE_R).slice(0,CASTLE.STONE_TAKE),
            consumed:0,netAt:0};
        if(local&&cost!=null){
            S.mana=Math.max(0,S.mana-cost);
            S.noteInvisibleAction(S._myId());
            this.api.hud('Замок растёт · держите палочку');
        }
        const p=new V3(rec.x,rec.y+2.2,rec.z);
        S.flash(p,0xffe0a2,4,.64);
        S.sound('earth',p,.85);
    }

    valid(rec) {
        return Number.isSafeInteger(rec?.id)&&rec.id>ID_START&&[rec.x,rec.y,rec.z,rec.yaw,rec.progress].every(Number.isFinite)&&
            Math.abs(rec.x)<=586&&Math.abs(rec.z)<=586&&rec.progress>=0&&rec.progress<=1&&typeof rec.owner==='string';
    }

    mount(rec,state) {
        const old=this.records.get(rec.id);
        if(old)return old;
        this.nextId=Math.max(this.nextId,rec.id);
        rec.store=Array.isArray(rec.store)?rec.store:[];
        rec.extraStores=Array.isArray(rec.extraStores)?rec.extraStores:[[]];
        rec.extraStores[0]||=[];
        const town=this.api.village().addMagicCastle(rec,state),record={rec,town};
        this.records.set(rec.id,record);
        this.progress(record,rec.progress);
        return record;
    }

    progress(record,value) {
        const {rec,town}=record;
        rec.progress=clamp(Math.max(rec.progress,value),0,1);
        town.castleProgress(rec.progress,this.spells._targets());
        if(rec.progress<1||record.furnished)return;
        record.furnished=true;
        const home=town.castle,house=this.spells.house,{localX,localZ,y}=home.keep;
        house.mountStorage(rec,home,rec.id,town.localPoint(home,localX+5.26,y+.14,localZ+4.2),rec.store);
        house.mountStorage(rec,home,-(rec.id*8+1),town.localPoint(home,localX-5.26,y+.14,localZ+4.2),rec.extraStores[0]);
    }

    taking(job) {
        const rec=job.record.rec,S=this.spells;
        const available=Math.floor(job.age/CASTLE.TIME*job.rocks.length);
        if(available<=job.consumed)return;
        const taken=[];
        for(;job.consumed<available;job.consumed++){
            const rock=job.rocks[job.consumed];
            if(!this.api.takeCastleRock(rock.i))continue;
            taken.push(rock);
        }
        if(taken.length){
            this.stoneFx(rec,taken);
            this.api.net()?.send({t:'opmagiccastle',a:'stone',id:rec.id,rocks:taken});
        }
    }

    stoneFx(rec,rocks) {
        const S=this.spells;
        for(const rock of rocks){
            const p=new V3(...rock.p),edge=Math.atan2(p.z-rec.z,p.x-rec.x),to=new V3(rec.x+Math.cos(edge)*25,
                rec.y+2+rec.progress*13,rec.z+Math.sin(edge)*25);
            const velocity=to.clone().sub(p).multiplyScalar(.66);
            for(let i=0;i<4;i++)S.glow.spawn(p,velocity,BASE_COLORS[BLOCK.STONE],.24,1.35);
        }
    }

    update(dt) {
        const {api,spells:S}=this,net=api.net();
        this.clock+=dt;
        if(this.pending&&this.clock>=this.pending.until)this.pending=null;
        for(const record of this.records.values())if(record.town.castleBlocked?.size)this.progress(record,record.rec.progress);
        const job=this.job;
        if(!job)return;
        const {record}=job,rec=record.rec;
        if(job.local){
            const ready=S.noHarm||api.wandHeld();
            job.noWand=ready?0:job.noWand+dt;
            if(S.me.dead||S.me.stun||S.me.frozen||S.me.hp<job.hp||job.noWand>HOUSE_MAGIC.GRACE){this.stop();return;}
            if(net?.isClient&&ready&&this.clock>=job.next){
                job.next=this.clock+.65;
                net.send({t:'opmagiccastle',a:'hold',id:job.id});
            }
        }
        if(net?.isClient)return;
        if(!job.local&&(this.clock-job.lastHold>2.65||!api.remotes().has(rec.owner))){
            this.finish(false);return;
        }
        job.age=Math.min(CASTLE.TIME,job.age+dt);
        this.progress(record,job.age/CASTLE.TIME);
        this.taking(job);
        if(job.age>=CASTLE.TIME){this.finish(true);return;}
        if(this.clock>=job.netAt){
            job.netAt=this.clock+.24;
            net?.send({t:'opmagiccastle',a:'p',id:job.id,progress:rec.progress});
        }
    }

    stop() {
        const net=this.api.net();
        if(this.pending){
            net?.send({t:'opmagiccastle',a:'stop',id:this.pending.id});
            this.pending=null;
            return true;
        }
        if(!this.job?.local)return false;
        if(net?.isClient)net.send({t:'opmagiccastle',a:'stop',id:this.job.id});
        else this.finish(false);
        return true;
    }

    finish(ok) {
        const job=this.job,{rec}=job.record;
        this.complete(ok,rec.progress);
        this.api.net()?.send({t:'opmagiccastle',a:'end',id:job.id,ok,progress:rec.progress});
    }

    complete(ok,progress) {
        const {rec}=this.job.record,S=this.spells,local=this.job.local;
        this.progress(this.job.record,ok?1:progress);
        this.job=null;
        S.flash(new V3(rec.x,rec.y+(ok?11:2),rec.z),ok?0xffe7b9:0xb28e6d,ok?5:1.5,.48);
        if(local){
            if(ok)S._succeeded(NAME);
            this.api.hud(ok?'Каменный замок готов':'Строительство прервано · поднятые стены остались');
        }
    }

    touch(point) {
        const net=this.api.net();
        for(const {rec,town} of this.records.values())for(let i=0;i<town.doors.length;i++){
            const door=town.doors[i];
            if(door.part.broken||door.part.massHold||door.handle.getWorldPosition(new V3()).distanceToSquared(point)>.32**2)continue;
            if(net?.isClient)net.send({t:'opmagiccastle',a:'door-ask',id:rec.id,i,p:point.toArray()});
            else if(town.toggleDoor(door,point))net?.send({t:'opmagiccastle',a:'door',id:rec.id,i,angle:door.goal});
            return true;
        }
        return false;
    }

    snapshot() {return [...this.records.values()].map(({rec})=>rec);}

    restore(records,states) {
        for(const rec of records||[])if(this.valid(rec))this.mount(rec,states?.[rec.id]);
    }

    sync(id,net) {
        for(const {rec,town} of this.records.values()){
            if(this.job?.record.rec===rec)continue;
            net.sendTo(id,{from:'H',t:'opmagiccastle',a:'record',rec,state:town.snapshot()});
        }
        if(this.job)net.sendTo(id,{from:'H',t:'opmagiccastle',a:'start',rec:this.job.record.rec,id:this.job.id,age:this.job.age});
    }

    receive(m,net) {
        const {api,spells:S}=this,job=this.job;
        if(net.isClient){
            if(m.from!=='H')return;
            if(m.a==='start'&&this.valid(m.rec)){
                const local=m.rec.owner===S._myId(),pending=this.pending;
                if(local&&pending?.id!==m.id){net.send({t:'opmagiccastle',a:'stop',id:m.id});return;}
                this.attach(m.rec,m.id,m.age,local?pending.cost:undefined);
                if(local)this.pending=null;
            }else if(m.a==='record'&&this.valid(m.rec))this.mount(m.rec,m.state);
            else if(m.a==='door'&&Number.isFinite(m.angle)){
                const door=this.records.get(m.id)?.town.doors[m.i];
                if(door&&!door.part.broken&&!door.part.massHold&&!door.locked)door.goal=clamp(m.angle,-1.43,1.43);
            }
            else if(m.a==='tree'&&Number.isSafeInteger(m.i)){
                const rec=this.records.get(m.id)?.rec;
                if(rec)api.houseTakeTree(m.i);
            }
            else if(m.a==='stone'&&Array.isArray(m.rocks)&&m.rocks.length<=CASTLE.STONE_TAKE){
                const {rec}=this.records.get(m.id)||{};
                if(!rec)return;
                const rocks=m.rocks.filter(r=>vec(r?.p)&&api.takeCastleRock(r.i));
                if(rocks.length)this.stoneFx(rec,rocks);
            }else if(m.a==='deny'&&this.pending?.id===m.id){
                this.pending=null;api.hud('Здесь не хватает места или камня для замка');
            }else if(job?.id===m.id&&Number.isFinite(m.progress)){
                if(m.a==='p')this.progress(job.record,m.progress);
                if(m.a==='end')this.complete(m.ok,m.progress);
            }
            return;
        }
        const peer=api.remotes().get(m.from),pose=peer?.target;
        if(!pose||peer.dead||!Number.isSafeInteger(m.id))return;
        if(m.a==='door-ask'&&vec(m.p)){
            const fort=this.records.get(m.id),door=fort?.town.doors[m.i],point=new V3(...m.p);
            if(door&&!door.part.massHold&&point.distanceToSquared(pose)<8&&door.handle.getWorldPosition(new V3()).distanceToSquared(point)<.64&&
                fort.town.toggleDoor(door,point))net.send({t:'opmagiccastle',a:'door',id:m.id,i:m.i,angle:door.goal});
            return;
        }
        if(m.a==='ask'&&!job&&!S.house.job&&vec(m.d)&&Number.isFinite(m.yaw)){
            const d=new V3(...m.d),p=new V3(pose.x,pose.y,pose.z);
            const rec=Math.abs(d.lengthSq()-1)<.15&&this.plan(p,d.normalize(),m.yaw,m.from,S.noHarm);
            if(rec)this.start(rec,m.id);
            else net.sendTo(m.from,{from:'H',t:'opmagiccastle',a:'deny',id:m.id});
            return;
        }
        if(job?.record.rec.owner!==m.from||job.id!==m.id)return;
        if(m.a==='hold')job.lastHold=this.clock;
        if(m.a==='stop')this.finish(false);
    }
}
