import { PointLight, Vector3 } from 'three';
import { BLOCK } from '../src/world/Terrain.js';
import { ICE_BLOCK } from '../src/world/IceCastle.js';
import { ICE_MAGIC, iceCastleMagicSteps, rotTowards, toLocal, waterOrSnowNear } from '../src/world/IceMagicPlan.js';
import { ICE_SPELL } from '../src/game/IceMagic.js';
import { SHAPE } from '../src/world/BlockShapes.js';
import { inWard, mayPass } from '../src/game/HouseWards.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';

const NAME='IceCastle', V3=Vector3, FIRST_ID=200000000;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const vec=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

export class OpushkaIceCastle {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.clock=0;
        this.next=FIRST_ID;
        this.halls=new Map();
    }

    material(x,z) {return this.spells.iceBridge.surfaceMaterial(x,z);}

    source(p) {
        return waterOrSnowNear({topLayer:()=>0,get:(x,_y,z)=>this.material(x,z)},p.x,p.z,ICE_SPELL.NEED_CASTLE);
    }

    survey(p,yaw,by,free) {
        const S=this.spells,{api}=this,r=ICE_MAGIC.FLOOR_R;
        const x=Math.round(p.x),z=Math.round(p.z),rot=rotTowards(-Math.sin(yaw),-Math.cos(yaw));
        if(Math.abs(x)>597||Math.abs(z)>597)return null;
        const foot=api.liftFloor(x,z,p.y+.23);
        if(!Number.isFinite(foot))return null;
        if(!free){
            if(!this.source(p)||Math.abs(foot-p.y)>.85||api.wallWorld.wet(x,foot,z))return null;
            if(api.village().homes.some(home=>Math.hypot(home.x-x,home.z-z)<r+Math.min(17,home.width*.5||3)))return null;
            for(const ward of S.wards.list.values()){
                if(!mayPass(ward,S.wards.keyOf(by))&&!ward.ids?.includes(by)&&inWard(ward,new V3(x,foot+.3,z),r))return null;
            }
        }
        for(const room of this.halls.values())if(Math.hypot(room.rec.x-x,room.rec.z-z)<r*2+4)return null;
        const heights=[];
        for(let dx=-r;dx<=r;dx+=3)for(let dz=-r;dz<=r;dz+=3){
            if(dx*dx+dz*dz>r*r)continue;
            heights.push(api.liftFloor(x+dx,z+dz,foot+.44));
        }
        heights.sort((a,b)=>a-b);
        const y=Math.min(foot+ICE_MAGIC.LIFT_MAX,Math.max(foot,heights[Math.floor(heights.length*.90)]))+.06;
        const cold=this.material(x,z)===BLOCK.SNOW||
            [[-6,0],[6,0],[0,-6],[0,6]].filter(([dx,dz])=>this.material(x+dx,z+dz)===BLOCK.SNOW).length>=3;
        return {x,z,y,foot,rot,yaw:rot*Math.PI*.5,cold,owner:by};
    }

    cast() {
        const S=this.spells,{api}=this,P=api.player();
        if(this.job||this.pending||S.iceBridge.mine)return;
        if(!S.noHarm&&(!P.grounded||P.swimming||P.flying||!this.source(P.pos))){
            api.hud('Встаньте на землю возле воды или снега');
            return;
        }
        const cost=S.noHarm?0:SPELL_COST[NAME]*elementK(api.element(),NAME);
        if(S.mana<cost){api.hud('Не хватает маны');return;}
        this.pending={cost,until:this.clock+ICE_SPELL.STOMP_WAIT,stomp:api.pose()?.stompAt||0};
        api.hud(api.armsLive()?'Топните ногой · если ноги вне кадра, резко опустите обе руки':'Скажите «Stand», чтобы начать замок');
    }

    stamp(fallback=false) {
        const pending=this.pending,S=this.spells,{api}=this,P=api.player();
        if(!pending||pending.id!=null||fallback&&api.armsLive())return false;
        if(S.mana<pending.cost){api.hud('Не хватает маны');return true;}
        const rec=this.survey(P.pos,P.yaw,S._myId(),S.noHarm);
        if(!rec){api.hud('Для замка нужно свободное место возле воды или снега');return true;}
        const id=++S._seq,net=api.net();
        if(net?.isClient){
            pending.id=id;pending.until=this.clock+6;
            net.send({t:'opicecastle',a:'ask',id,yaw:P.yaw,free:S.noHarm});
        }else this.start(rec,S._myId(),id);
        return true;
    }

    lift() {
        const pose=this.api.pose()?.armLift;
        if(pose)return ((pose.left||0)+(pose.right||0))*.5;
        if(!this.api.armsLive()){
            const aim=this.spells.builder.aim();
            if(aim)return 1+aim.d.y;
        }
        return 0;
    }

    pendingStep() {
        const pending=this.pending,{api,spells:S}=this;
        if(!pending)return;
        if(this.clock>=pending.until||S.me.dead){this.pending=null;return;}
        if(pending.id!=null||!api.armsLive())return;
        const pose=api.pose(),lift=this.lift(),legs=pose?.legsSeenAt&&performance.now()-pose.legsSeenAt<3000;
        if(pose?.stompAt>pending.stomp){this.stamp();return;}
        if(!legs){
            if(lift>=ICE_SPELL.SLAM_UP)pending.highAt=this.clock;
            else if(lift<=ICE_SPELL.SLAM_DOWN&&pending.highAt!=null&&this.clock-pending.highAt<ICE_SPELL.SLAM_MS*.001){
                pending.highAt=null;
                this.stamp();
            }
        }
    }

    start(rec,by,id) {
        const packet={a:'start',rec:{...rec,id:++this.next},by,id};
        this.attach(packet,true);
        this.api.net()?.send({t:'opicecastle',...packet});
    }

    attach(m,host=false) {
        const rec=m.rec;
        if(this.job||!this.valid(rec))return false;
        this.next=Math.max(this.next,rec.id);
        const job={rec,id:m.id,by:m.by,age:0,want:0,f:0,index:0,baseIndex:0,next:0,until:this.clock+ICE_SPELL.IDLE,nextSound:0,
            floor:[],walls:[],waiting:[],placed:0};
        if(host)job.plan=iceCastleMagicSteps({x:rec.x,z:rec.z,G:0,rot:rec.rot});
        this.job=job;
        const p=new V3(rec.x,rec.foot+.12,rec.z);
        this.spells.flash(p,0xaeeeff,4,.68);
        this.spells.sound('freeze',p,.75);
        if(m.by===this.spells._myId()&&this.pending&&(host||this.pending.id===m.id)){
            this.spells.mana=Math.max(0,this.spells.mana-this.pending.cost);
            this.spells.noteInvisibleAction(m.by);
            this.pending=null;
            this.api.hud('Поднимайте обе руки, чтобы вырастить замок');
        }
        return true;
    }

    makePlan(job) {
        const {rec}=job,result=job.plan.next();
        if(!result.done)return;
        const bridge=this.spells.bridge,plan=result.value;
        const cell=([x,L,z,material,t])=>{
            const progress=Math.min(1,t);
            const life=rec.cold?0:ICE_SPELL.MELT_START+(ICE_SPELL.MELT_END-ICE_SPELL.MELT_START)*(1-progress*.9);
            const data={x,z,y:rec.y-1+L,material,t:progress,shape:SHAPE.FULL,hp:material===ICE_BLOCK.DARK?3.1:2.5,
                until:life?bridge.clock+life:undefined};
            if(material!==ICE_BLOCK.FLOOR||L<1||L>8)return data;
            const [u,v]=toLocal(rec,x,z),angle=Math.atan2(u,v),r=Math.hypot(u,v);
            if(r<6.7||r>9.5||angle>-.95||angle<-2.67)return data;
            const rise=(xx,zz)=>{
                const [u,v]=toLocal(rec,xx,zz);
                return 9*clamp((-.95-Math.atan2(u,v))/1.68,0,1);
            };
            return {...data,y:rec.y+rise(x,z)-.34,shape:SHAPE.SLAB,
                sx:rise(x+.5,z)-rise(x-.5,z),sz:rise(x,z+.5)-rise(x,z-.5)};
        };
        job.floor=plan.floor.map(row=>({...cell(row),r:Math.hypot(row[0]-rec.x,row[2]-rec.z)})).sort((a,b)=>a.r-b.r);
        job.walls=plan.cells.map(cell);
        job.columns=[];
        const R=ICE_MAGIC.FLOOR_R,step=ICE_MAGIC.PILLAR_STEP;
        for(let dx=-R;dx<=R;dx+=step)for(let dz=-R;dz<=R;dz+=step){
            if(dx*dx+dz*dz>(R-1)**2)continue;
            for(const [ox,oz] of [[0,0],[1,0],[0,1]]){
                const x=rec.x+dx+ox,z=rec.z+dz+oz;
                const base=this.api.liftFloor(x,z,rec.y+.23);
                const depth=Math.min(ICE_MAGIC.PILLAR_DEEP,Math.max(0,Math.floor(rec.y-1-base+.55)));
                for(let i=depth;i>=1;i--)job.columns.push(cell([x,-i,z,ICE_BLOCK.DARK,0]));
            }
        }
        job.plan=null;
    }

    request(job,want) {
        if(want>job.want+1e-4)job.until=this.clock+ICE_SPELL.IDLE;
        job.want=Math.max(job.want,want);
    }

    raiseCaster(job,dt) {
        if(job.by!==this.spells._myId()||job.age>ICE_SPELL.FLOOR_T+2)return;
        const P=this.api.player(),{rec}=job;
        if(Math.hypot(P.pos.x-rec.x,P.pos.z-rec.z)>2.4||P.pos.y>rec.y+.08||P.pos.y<rec.foot-.25)return;
        const y=Math.min(rec.y+.025,rec.foot+(rec.y-rec.foot+.025)*clamp(job.age/ICE_SPELL.FLOOR_T,0,1));
        if(P.pos.y>=y)return;
        P.pos.y=y;
        P.grounded=true;
        P.vy=0;
        P.vel.y=0;
    }

    grow(job,dt) {
        if(job.plan){this.makePlan(job);return;}
        const {api,spells:S}=this,bridge=S.bridge,actors=S._targets(),ready=[];
        const add=(cell,until)=>{
            if(actors.some(actor=>bridge.occupied(cell,actor))){
                if(this.clock<until)job.waiting.push({cell,until});
                return;
            }
            if(api.wallWorld.blocked(cell.x,cell.y+.25,cell.z)&&
                api.solid(cell.x,cell.y+.30,cell.z)<.03)return;
            ready.push(cell);
        };
        const radius=Math.min(1,job.age/ICE_SPELL.FLOOR_T)*(ICE_MAGIC.FLOOR_R+.25);
        const deadline=performance.now()+ICE_SPELL.BUDGET_MS;
        const limit=()=>ready.length>=110||performance.now()>deadline;
        const previous=job.waiting;
        job.waiting=[];
        for(const {cell,until} of previous)add(cell,until);
        for(;job.baseIndex<job.floor.length&&!limit();job.baseIndex++){
            const cell=job.floor[job.baseIndex];
            if(cell.r>radius)break;
            add(cell,this.clock+2.7);
        }
        while(job.columns.length&&!limit())add(job.columns.pop(),this.clock+2.7);
        if(job.baseIndex>=job.floor.length&&!job.columns.length&&job.age>=ICE_SPELL.FLOOR_T){
            job.f=Math.min(job.want,job.f+ICE_SPELL.RISE*dt);
            for(;job.index<job.walls.length&&!limit();job.index++){
                const cell=job.walls[job.index];
                if(cell.t>job.f+1e-6)break;
                add(cell,this.clock+2.7);
            }
        }
        const n=bridge.placeBuilds(ready);job.placed+=n;
        if(n&&this.clock>job.nextSound){
            job.nextSound=this.clock+.24;
            const c=ready[ready.length-1],p=[c.x,c.y+.62,c.z];
            this.spark(p);
            api.net()?.send({t:'opicecastle',a:'spark',p});
        }
        if(job.f>=1&&job.index>=job.walls.length&&!job.waiting.length)this.finish(true);
    }

    spark(p) {
        const v=new V3(...p),S=this.spells;
        S.flash(v,0xa9eaff,1.7,.32);S.sound('freeze',v,.25);
    }

    update(dt) {
        this.clock+=dt;this.pendingStep();
        const S=this.spells,{api}=this,net=api.net(),job=this.job;
        if(job){
            job.age+=dt;
            if(job.by===S._myId()){
                if(S.me.dead||S.me.stun||S.me.frozen){this.stop();return;}
                this.raiseCaster(job,dt);
                const lift=this.lift(),want=clamp((lift-ICE_SPELL.LIFT_LO)/(ICE_SPELL.LIFT_HI-ICE_SPELL.LIFT_LO),0,1);
                if(!net?.isClient)this.request(job,want);
                else if(this.clock>=job.next){
                    job.next=this.clock+.15;
                    net.send({t:'opicecastle',a:'grow',id:job.id,want});
                }
            }
            if(!net?.isClient){
                if(this.clock>=job.until||job.by!==S._myId()&&(!api.remotes().has(job.by)||api.remotes().get(job.by).dead))this.finish(false);
                else this.grow(job,dt);
            }
        }
        for(const [id,hall] of this.halls){
            if(hall.rec.until!=null&&S.bridge.clock>=hall.rec.until){
                this.remove(id);
                if(!net?.isClient)net?.send({t:'opicecastle',a:'gone',id});
            }else hall.light.visible=!hall.town.homes[0].chandelier.broken&&api.player().pos.distanceToSquared(hall.light.position)<42**2;
        }
    }

    stop() {
        if(this.pending){
            if(this.pending.id!=null)this.api.net()?.send({t:'opicecastle',a:'stop',id:this.pending.id});
            this.pending=null;
            return true;
        }
        if(this.job?.by!==this.spells._myId())return false;
        const net=this.api.net();
        if(net?.isClient)net.send({t:'opicecastle',a:'stop',id:this.job.id});
        else this.finish(false);
        return true;
    }

    finish(done) {
        const {job}=this;
        const rec={...job.rec,until:job.rec.cold?undefined:this.spells.bridge.clock+ICE_SPELL.MELT_END-job.age};
        this.complete(job.id,done,rec);
        this.api.net()?.send({t:'opicecastle',a:'end',id:job.id,done,rec:this.pack(rec)});
    }

    complete(id,done,rec) {
        if(this.job?.id!==id)return;
        const {by}=this.job,S=this.spells;
        this.job=null;
        if(done){
            this.mount(rec);
            this.spark([rec.x,rec.y+8,rec.z]);
        }
        if(by===S._myId()){
            if(done)S._succeeded(NAME);
            this.api.hud(done?'Ледяной замок готов':'Лёд перестал расти');
        }
    }

    valid(rec) {
        return Number.isSafeInteger(rec?.id)&&rec.id>FIRST_ID&&[rec.x,rec.y,rec.z,rec.foot,rec.yaw].every(Number.isFinite)&&
            Math.abs(rec.x)<=597&&Math.abs(rec.z)<=597;
    }

    pack(rec) {
        const {until,...data}=rec;
        return until==null?data:{...data,life:Math.max(0,until-this.spells.bridge.clock)};
    }

    unpack(rec) {
        if(!this.valid(rec)||!rec.cold&&!(rec.life>0&&rec.life<=ICE_SPELL.MELT_END))return null;
        const {life,...packed}=rec;
        return {...packed,until:rec.cold?undefined:this.spells.bridge.clock+life};
    }

    mount(rec,state) {
        if(!this.valid(rec)||this.halls.has(rec.id))return;
        this.next=Math.max(this.next,rec.id);
        const town=this.api.village().addIceHall(rec,state),light=new PointLight(0xc8e9ff,42,32,1.45);
        light.position.set(rec.x,rec.y+8,rec.z);
        this.api.scene.add(light);
        this.halls.set(rec.id,{rec,town,light});
    }

    remove(id) {
        const hall=this.halls.get(id);
        if(!hall)return;
        hall.light.removeFromParent();
        const village=this.api.village(),site=village.sites.find(s=>s.instance===hall.town);
        if(site)village.removePlayerHome(site);
        this.halls.delete(id);
    }

    touch(point) {
        const net=this.api.net();
        for(const {rec,town} of this.halls.values())for(let i=0;i<town.doors.length;i++){
            const door=town.doors[i];
            if(door.part.broken||door.handle.getWorldPosition(new V3()).distanceToSquared(point)>.32**2)continue;
            if(net?.isClient)net.send({t:'opicecastle',a:'gate-ask',id:rec.id,i,p:point.toArray()});
            else if(town.toggleDoor(door,point))net?.send({t:'opicecastle',a:'gate',id:rec.id,i,angle:door.goal});
            return true;
        }
        return false;
    }

    snapshot() {return [...this.halls.values()].map(({rec})=>this.pack(rec));}

    restore(records,states) {
        for(const packed of records||[]){
            const rec=this.unpack(packed);
            if(rec)this.mount(rec,states?.[rec.id]);
        }
    }

    sync(id,net) {
        for(const {rec,town} of this.halls.values())
            net.sendTo(id,{from:'H',t:'opicecastle',a:'hall',rec:this.pack(rec),state:town.snapshot()});
        if(this.job)net.sendTo(id,{from:'H',t:'opicecastle',a:'start',id:this.job.id,by:this.job.by,rec:this.job.rec});
    }

    receive(m,net) {
        const {api,spells:S}=this;
        if(net.isClient){
            if(m.from!=='H')return;
            if(m.a==='start'){
                if(m.by===S._myId()&&this.pending?.id!==m.id){net.send({t:'opicecastle',a:'stop',id:m.id});return;}
                this.attach(m);
            }else if(m.a==='end'){
                const rec=this.unpack(m.rec);
                if(rec)this.complete(m.id,m.done,rec);
            }else if(m.a==='spark'&&vec(m.p))this.spark(m.p);
            else if(m.a==='gone')this.remove(m.id);
            else if(m.a==='hall'&&m.rec)this.restore([m.rec],{[m.rec.id]:m.state});
            else if(m.a==='gate'&&Number.isFinite(m.angle)){
                const door=this.halls.get(m.id)?.town.doors[m.i];
                if(door&&!door.part.broken&&!door.locked)door.goal=clamp(m.angle,-1.43,1.43);
            }
            else if(m.a==='deny'&&m.id===this.pending?.id){
                this.pending=null;api.hud('Здесь не получилось вырастить ледяной замок');
            }
            return;
        }
        const peer=api.remotes().get(m.from),p=peer?.target;
        if(!p||peer.dead||!Number.isSafeInteger(m.id))return;
        if(m.a==='gate-ask'&&vec(m.p)){
            const hall=this.halls.get(m.id),door=hall?.town.doors[m.i],point=new V3(...m.p);
            if(door&&point.distanceToSquared(p)<8&&door.handle.getWorldPosition(new V3()).distanceToSquared(point)<.64&&
                hall.town.toggleDoor(door,point))net.send({t:'opicecastle',a:'gate',id:m.id,i:m.i,angle:door.goal});
            return;
        }
        if(m.a==='ask'&&!this.job&&Number.isFinite(m.yaw)){
            const rec=this.survey(new V3(p.x,p.y,p.z),m.yaw,m.from,S.noHarm&&m.free);
            if(rec)this.start(rec,m.from,m.id);
            else net.sendTo(m.from,{from:'H',t:'opicecastle',a:'deny',id:m.id});
            return;
        }
        if(this.job?.by!==m.from||this.job.id!==m.id)return;
        if(m.a==='grow'&&Number.isFinite(m.want))this.request(this.job,clamp(m.want,0,1));
        if(m.a==='stop')this.finish(false);
    }
}
