import { Vector3 } from 'three';
import { BLOCK } from '../src/world/Terrain.js';
import { ICE_BLOCK } from '../src/world/IceCastle.js';
import { ICE_MAGIC, iceBridgePlan, waterOrSnowNear } from '../src/world/IceMagicPlan.js';
import { ICE_SPELL } from '../src/game/IceMagic.js';
import { SHAPE } from '../src/world/BlockShapes.js';
import { inWard, mayPass } from '../src/game/HouseWards.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';
import { PANEL_X, PANEL_Z } from './opushka-bridge.js';

const NAME='IceBridge', V3=Vector3;
const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));
const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

export class OpushkaIceBridge {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.clock=0;
        this.jobs=new Map();
    }

    surfaceMaterial(x,z) {
        const {api}=this;
        if(api.waterAt(x,z))return BLOCK.WATER;
        const y=api.groundH(x,z);
        return api.wallWorld.material(x,y,z);
    }

    aimGround(o,d,max=ICE_SPELL.AIM) {
        const {api}=this,p=new V3();
        for(let i=.5;i<=max;i+=.5){
            p.copy(o).addScaledVector(d,i);
            if(api.solid(p.x,p.y,p.z)>=0)return p.setY(api.liftFloor(p.x,p.z,p.y+.22));
        }
        return null;
    }

    buildPlan(p,o,d,by) {
        const {api,spells:S}=this;
        const hit=this.aimGround(o,d);
        if(!hit)return {why:'Покажите рукой на берег в пределах 60 м'};
        const horizontal=new V3(hit.x-p.x,0,hit.z-p.z),span=horizontal.length();
        if(span<ICE_MAGIC.BRIDGE_MIN+1.5||span>ICE_MAGIC.BRIDGE_MAX+1.5)return {why:'Ледяной мост должен быть от 5 до 60 м'};
        const here=p.clone().addScaledVector(horizontal.normalize(),1.5);
        if(Math.abs(here.x)>615||Math.abs(here.z)>615||Math.abs(hit.x)>615||Math.abs(hit.z)>615)return {why:'Мост выходит за границу мира'};
        here.y=api.liftFloor(here.x,here.z,p.y+.3);
        if(Math.abs(here.y-hit.y)>ICE_MAGIC.BRIDGE_RISE)return {why:'Слишком большой перепад высоты берегов'};
        const material=(x,_layer,z)=>this.surfaceMaterial(x,z);
        const source=waterOrSnowNear({topLayer:()=>0,get:material},here.x,here.z,ICE_SPELL.NEED_BRIDGE);
        if(!source)return {why:'Подойдите ближе к воде или снегу'};
        const len=span-1.5,dir=horizontal;
        const ward=S.wards.list.size&&[...S.wards.list.values()].some(w=>{
            if(mayPass(w,S.wards.keyOf(by))||w.ids?.includes(by))return false;
            const flat=clamp((w.c.x-here.x)*dir.x+(w.c.z-here.z)*dir.z,0,len);
            const q=here.clone().lerp(hit,flat/len).add(new V3(0,1,0));
            return inWard(w,q,2);
        });
        if(ward)return {why:'Мост прошёл бы через чужой защитный купол'};
        const cold=material((here.x+hit.x)/2,0,(here.z+hit.z)/2)===BLOCK.SNOW||
            material(here.x,0,here.z)===BLOCK.SNOW&&material(hit.x,0,hit.z)===BLOCK.SNOW;
        const aL=Math.round(here.y)+1,bL=Math.round(hit.y)+1,rise=Math.min(9,1+.13*len);
        const baked=iceBridgePlan({ax:here.x,az:here.z,aL,bx:hit.x,bz:hit.z,bL});
        const rail=Math.abs(dir.x)>=Math.abs(dir.z)?PANEL_X:PANEL_Z;
        const slope=(hit.y-here.y)/len,sourceRise=rise*.84;
        const cells=baked.cells.map(([x,L,z,material,t])=>{
            const delta=L-Math.round(aL+(bL-aL)*t+rise*4*t*(1-t));
            const u=clamp(((x-here.x)*dir.x+(z-here.z)*dir.z)/len,0,1);
            const dy=slope+4*sourceRise*(1-2*u)/len;
            const y=here.y+(hit.y-here.y)*u+sourceRise*4*u*(1-u)-.26+
                (delta>0?.34+(delta-1)*.66:delta*.37);
            const fade=delta>0?.11:delta<0?.97:.66;
            return {x,y,z,t,material,shape:delta>0?rail:SHAPE.SLAB,hp:material===ICE_BLOCK.DARK?3.1:2.3,
                sx:dy*dir.x,sz:dy*dir.z,life:cold?0:ICE_SPELL.MELT_START+
                    (ICE_SPELL.MELT_END-ICE_SPELL.MELT_START)*clamp(fade+(1-u)*.025,0,1)};
        });
        return {here,hit,len,cells,cold};
    }

    get mine() { return this.jobs.get(this.spells._myId()); }

    cast() {
        const S=this.spells,{api}=this,P=api.player(),net=api.net();
        if(this.mine||this.pending)return;
        if(!S.noHarm&&(!P.grounded||P.swimming||P.flying)){api.hud('Встаньте на берег');return;}
        const aim=S.builder.aim();
        if(!aim){api.hud('Поднимите руку и укажите на берег');return;}
        const plan=this.buildPlan(P.pos,aim.o,aim.d,S._myId());
        if(!plan.cells){api.hud(plan.why);return;}
        const cost=S.noHarm?0:SPELL_COST[NAME]*elementK(api.element(),NAME);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost,until:this.clock+6};
            net.send({t:'opicebridge',a:'ask',id,o:aim.o.toArray(),d:aim.d.toArray()});
        }else{
            this.start(plan,S._myId(),id);
            this.paid(cost);
        }
    }

    paid(cost) {
        const S=this.spells;
        S.mana=Math.max(0,S.mana-cost);
        S.noteInvisibleAction(S._myId());
        this.api.hud('Держите руку на дальнем берегу, чтобы вырастить мост');
    }

    start(plan,by,id) {
        this.attach({by,id,fromPoint:plan.here.toArray(),toPoint:plan.hit.toArray(),len:plan.len,cold:plan.cold},plan.cells);
        this.api.net()?.send({t:'opicebridge',a:'start',by,id,fromPoint:plan.here.toArray(),toPoint:plan.hit.toArray(),len:plan.len,cold:plan.cold});
    }

    attach(data,cells=null) {
        if(this.jobs.has(data.by))return false;
        const p=new V3(...data.fromPoint),end=new V3(...data.toPoint);
        const job={id:data.id,by:data.by,p,end,len:data.len,cells,index:0,waiting:[],f:0,want:0,
            activeUntil:this.clock+ICE_SPELL.IDLE,sendAt:0,sparkAt:0,placed:0};
        this.jobs.set(data.by,job);
        this.spells.flash(p,0xc1f3ff,2.5,.44);
        this.spells.sound('freeze',p,.58);
        return true;
    }

    pointProgress(job,aim) {
        const p=this.aimGround(aim.o,aim.d,ICE_SPELL.AIM+6)||aim.o.clone().addScaledVector(aim.d,ICE_SPELL.AIM);
        const dx=job.end.x-job.p.x,dz=job.end.z-job.p.z;
        const f=clamp(((p.x-job.p.x)*dx+(p.z-job.p.z)*dz)/(dx*dx+dz*dz),0,1);
        return f>.998?1:f;
    }

    requestGrowth(job,aim) {
        if(!aim)return;
        const want=this.pointProgress(job,aim);
        if(want>job.want+1e-4)job.activeUntil=this.clock+ICE_SPELL.IDLE;
        job.want=Math.max(job.want,want);
    }

    localStep(job,net) {
        const S=this.spells,aim=S.builder.aim();
        if(S.me.dead||S.me.stun||S.me.frozen){this.stop();return;}
        if(!net?.isClient)this.requestGrowth(job,aim);
        else if(aim&&this.clock>=job.sendAt){
            job.sendAt=this.clock+.15;
            net.send({t:'opicebridge',a:'grow',id:job.id,o:aim.o.toArray(),d:aim.d.toArray()});
        }
    }

    grow(job,dt) {
        const {api,spells:S}=this,bridge=S.bridge;
        job.f=Math.min(job.want,job.f+ICE_SPELL.BRIDGE_SPEED*dt/job.len);
        if(job.f<=0)return;
        const ready=[];
        const actors=S._targets();
        const add=(cell,until)=>{
            if(actors.some(actor=>bridge.occupied(cell,actor))){
                if(this.clock<until)job.waiting.push({cell,until});
                return;
            }
            if(api.wallWorld.blocked(cell.x,cell.y+.19,cell.z)||bridge.blocks(cell.x,cell.y+.11,cell.z,.06,.16))return;
            ready.push({...cell,until:cell.life?bridge.clock+cell.life:undefined});
        };
        const previous=job.waiting;
        job.waiting=[];
        for(const {cell,until} of previous)add(cell,until);
        for(let n=0;n<80&&job.index<job.cells.length&&job.cells[job.index].t<=job.f;n++){
            add(job.cells[job.index++],this.clock+1.6);
        }
        const made=bridge.placeBuilds(ready);
        job.placed+=made;
        if(made&&this.clock>=job.sparkAt){
            job.sparkAt=this.clock+.26;
            const c=ready[ready.length-1],p=new V3(c.x,c.y+.36,c.z);
            S.flash(p,0xaeeaff,1.1,.24);
            S.sound('freeze',p,.24);
            api.net()?.send({t:'opicebridge',a:'spark',p:p.toArray()});
        }
        if(job.f>=1&&job.index===job.cells.length&&!job.waiting.length)this.end(job,job.placed>0);
    }

    update(dt) {
        this.clock+=dt;
        const net=this.api.net(),mine=this.mine;
        if(this.pending&&this.clock>=this.pending.until)this.pending=null;
        if(mine)this.localStep(mine,net);
        if(net?.isClient)return;
        for(const job of this.jobs.values()){
            if(this.clock>=job.activeUntil||job.by!==this.spells._myId()&&
                (!this.api.remotes().has(job.by)||this.api.remotes().get(job.by).dead)){this.end(job,false);continue;}
            this.grow(job,dt);
        }
    }

    stop() {
        const job=this.mine,net=this.api.net();
        if(!job)return false;
        if(net?.isClient)net.send({t:'opicebridge',a:'stop',id:job.id});
        else this.end(job,false);
        return true;
    }

    end(job,done) {
        this.finished(job.by,job.id,done);
        this.api.net()?.send({t:'opicebridge',a:'end',id:job.id,by:job.by,done});
    }

    finished(by,id,done) {
        if(this.jobs.get(by)?.id!==id)return;
        this.jobs.delete(by);
        if(by===this.spells._myId()){
            if(done)this.spells._succeeded(NAME);
            this.api.hud(done?'Ледяной мост готов':'Лёд перестал расти');
        }
    }

    receive(m,net) {
        const S=this.spells,{api}=this;
        if(net.isClient){
            if(m.from!=='H')return;
            if(m.a==='start'&&m.by===S._myId()&&this.pending?.id!==m.id){
                net.send({t:'opicebridge',a:'stop',id:m.id});
                return;
            }
            if(m.a==='start'&&vector(m.fromPoint)&&vector(m.toPoint)&&m.len>=5&&m.len<=60&&this.attach(m)){
                if(m.by===S._myId()&&this.pending?.id===m.id){this.paid(this.pending.cost);this.pending=null;}
            }else if(m.a==='end')this.finished(m.by,m.id,m.done);
            else if(m.a==='spark'&&vector(m.p)){
                const p=new V3(...m.p);
                S.flash(p,0xaeeaff,1.1,.24);S.sound('freeze',p,.24);
            }else if(m.a==='deny'&&this.pending?.id===m.id){this.pending=null;api.hud('Здесь не получилось вырастить ледяной мост');}
            return;
        }
        const peer=api.remotes().get(m.from),p=peer?.target,job=this.jobs.get(m.from);
        if(!p||peer.dead||!Number.isSafeInteger(m.id))return;
        if(m.a==='stop'&&job?.id===m.id){this.end(job,false);return;}
        if(!vector(m.o)||!vector(m.d))return;
        const o=new V3(...m.o),d=new V3(...m.d);
        if(o.distanceToSquared(p)>16||Math.abs(d.lengthSq()-1)>.15)return;
        d.normalize();
        if(m.a==='grow'&&job?.id===m.id)this.requestGrowth(job,{o,d});
        if(m.a!=='ask'||job)return;
        const plan=this.buildPlan(new V3(p.x,p.y,p.z),o,d,m.from);
        if(plan.cells)this.start(plan,m.from,m.id);
        else net.sendTo(m.from,{from:'H',t:'opicebridge',a:'deny',id:m.id});
    }
}
