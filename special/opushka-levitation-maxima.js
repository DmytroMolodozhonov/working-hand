import { Box3, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Ray, Vector3 } from 'three';
import { LEV_MAX, crushDamage, effortNeed, tearReady, throwOf, wiggleStep } from '../src/game/LevitationMaxima.js';
import { aimOffset, applyAimOffset, fallDamage, steadyDir } from '../src/game/Levitation.js';
import { ModeKeeper, SWARM, SwarmSim, absorbOf, aimedAt, hitDamage, swarmDrain } from '../src/game/ItemSwarmRules.js';
import { RigidProp } from '../src/game/RigidProp.js';
import { P } from '../src/game/Ragdoll.js';

const up = new Vector3(0,1,0);
const name = LEV_MAX.NAME;
const vector = a => Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const unit = a => vector(a)&&Math.abs(a.reduce((sum,x)=>sum+x*x,0)-1)<.05;

export class OpushkaLevitationMaxima {
    constructor(spells){
        this.spells=spells;
        this.api=spells.api;
        this.runs=new Map();
        this.heldActors=new Map();
        this.planted=new Map();
        this.clock=0;
    }

    get mine(){return this.runs.get(this.spells._myId());}

    id(body){
        return body.kind==='me'?this.spells._myId():body.kind==='pig'?'pig:'+body.i:body.id;
    }

    eligible(body,by,origin){
        const id=this.id(body),S=this.spells;
        return id!==by&&!this.heldActors.has(id)&&!S._worldHit(origin,body.c,0)&&
            !S._shieldHit(origin,body.c,by,true,false,shield=>shield.gods||shield.sphere);
    }

    items(run=null){
        const entries=this.api.inventory()?.loose||[], net=this.api.net();
        const result=[];
        for(const entry of entries){
            const {item, model}=entry;
            if(entry.onTake||entry.massLift&&!run?.objects.has(entry)||net&&!item.uid)continue;
            result.push({entry,id:item.uid||entry, x:model.position.x,y:model.position.y,z:model.position.z});
        }
        return result;
    }

    pick(o,d,by){
        const S=this.spells, end=o.clone().addScaledVector(d,LEV_MAX.RANGE), wall=S._worldHit(o,end,0,true);
        const shield=S._shieldHit(o,end,by,true,false,shield=>shield.gods||shield.sphere);
        const limit=Math.min(wall?.t??1,shield?.t??1)*LEV_MAX.RANGE;
        let target, best=Infinity;
        const bodies=S._targets().concat(S.alive?.targets()||[]);
        for(const body of bodies){
            const offset=body.c.clone().sub(o), distance=offset.length(), angle=d.angleTo(offset);
            const rank=distance+angle*20;
            if(distance>limit+body.r||angle>LEV_MAX.CONE||rank>=best||!this.eligible(body,by,o))continue;
            target=body;
            best=rank;
        }
        const items=this.items(), thing=aimedAt(items,o,d);
        if(thing&&thing.d<Math.min(limit,best)){
            const entry=items.find(item=>item.id===thing.id).entry;
            return {kind:'items',p:entry.model.position.clone(),thing:entry};
        }
        if(target){
            const nearby=bodies.filter(body=>body.c.distanceToSquared(target.c)<=LEV_MAX.GROUP_R**2&&this.eligible(body,by,o));
            return {kind:'group',p:target.c.clone(),members:nearby.slice(0,LEV_MAX.MAX_GROUP)};
        }
        if(!wall||shield&&shield.t<=wall.t)return null;
        if(wall.kind==='tree'&&!wall.tree.fell&&!wall.tree.sap){
            const t=wall.tree;
            return {kind:'tree',tree:t.i,p:new Vector3(t.x,t.y,t.z),size:Math.max(20,t.h*t.r*15)};
        }
        if(wall.kind==='house'||wall.kind==='wallrise')return this.api.massStructure(wall);
        if(wall.kind==='ground'&&!this.api.waterAt(wall.p.x,wall.p.z)&&wall.n.y>.25){
            return {kind:'earth',p:wall.p.clone(),size:21};
        }
        return null;
    }

    cast(){
        const {api,spells:S}=this,net=api.net(),by=S._myId();
        if(this.mine){
            if(this.clock-this.mine.at>=LEV_MAX.SAME_PHRASE)this.release(true);
            return;
        }
        if(this.pending||api.armRaised(api.wandHand())===false)return;
        const {o,d}=S.aim(false),target=this.pick(o,d,by);
        if(!target){api.hud('Укажите на существ, предмет, дерево, дом, стену или землю');return;}
        const cost=S.noHarm?0:LEV_MAX.COST;
        if(S.mana<cost){api.hud('Для «Вингардиум Левиоса Максима» нужно 50 маны');return;}
        const id=++S._seq;
        S.mana-=cost;
        S.releaseLift();
        if(net?.isClient){
            this.pending={id,cost,expires:this.clock+4};
            net.send({t:'opmasslift',mode:'ask',id,o:o.toArray(),d:d.toArray()});
        }else this.start(by,id,target,o,d);
    }

    start(by,id,desc,o,d){
        const offset=desc.p.clone().sub(o);
        const run={by,id,desc,kind:desc.kind,pos:desc.p.clone(),o,d,offset:aimOffset(d,offset),
            reach:Math.max(LEV_MAX.MIN_HOLD,offset.length()),steady:{},v:new Vector3(),at:this.clock,
            last:this.clock,sent:0,stage:'hold',hist:[],members:[],objects:new Map()};
        const body=this.spells._bodyOf(by);
        if(desc.kind==='group'){
            for(const entity of desc.members)this.attachBody(run,entity);
        }else if(desc.kind==='items'){
            run.swarm=new SwarmSim();
            run.control=new ModeKeeper();
            this.takeItem(run,desc.thing);
        }else{
            run.stage='rooted';
            run.work={};
            run.need=effortNeed(desc.kind,desc.size);
            wiggleStep(run.work,this.hand(o,d,body),this.clock,0);
        }
        this.runs.set(by,run);
        this.api.net()?.send({t:'opmasslift',mode:'start',by,id,kind:run.kind,p:run.pos.toArray()});
        this.beginEffects(run);
    }

    beginEffects(run){
        this.spells.sound('cast',run.pos,.7,0xc6a6ff);
        this.spells.flash(run.pos.clone().addScaledVector(up,.8),0xcfb8ff,.85,.2);
        if(run.by!==this.spells._myId())return;
        this.pending=null;
        this.spells._succeeded(name);
        if(run.stage==='rooted')this.api.hud('Раскачивайте палочку и тяните вверх');
    }

    hand(o,d,body){
        return {yaw:Math.atan2(d.x,d.z),pitch:Math.asin(Math.max(-1,Math.min(1,d.y))),rel:o.y-body.y};
    }

    attachBody(run,t){
        const id=this.id(t),subject=t.npc||t.pg||t.undead;
        const member={id,kind:t.kind,ref:subject,delta:t.c.clone().sub(run.pos),
            pos:t.c.clone(),top:t.c.y};
        if(t.kind==='resident'){
            if(!subject.rig.limp)this.api.fallResident?.(subject,new Vector3(),0);
            const limp=subject.rig.limp;
            if(!limp)return;
            limp.recovering=false;
            limp.doll.goal=limp.doll.rise=null;
            limp.levTarget={joint:P.SHL,position:t.c.clone()};
        }else if(t.kind==='pig'){
            subject.levitated=true;
            subject.state='ko';
            subject.ko=Math.max(subject.ko||0,2);
        }else if(t.undead)subject.massLift=true;
        this.heldActors.set(id,run);
        run.members.push(member);
    }

    moveBody(run,member,dt){
        const {api,spells:S}=this, {ref}=member;
        const wanted=run.pos.clone().add(member.delta);
        const ground=api.liftFloor(wanted.x,wanted.z,member.pos.y+.7);
        wanted.y=Math.max(ground+1.25,wanted.y);
        const next=member.pos.clone().lerp(wanted,1-Math.exp(-dt*4.8));
        if(!S._worldHit(member.pos,next,.11,false,run))member.pos.copy(next);
        const p=member.pos;
        member.top=Math.max(member.top,p.y);
        if(member.kind==='resident'&&ref.rig.limp?.levTarget)ref.rig.limp.levTarget.position.copy(p);
        if(member.kind==='pig')ref.pos.copy(p).addScaledVector(up,-.45);
        if(member.kind==='me')this.victimPose(p);
        if(member.kind==='undead')ref.model.position.copy(p).addScaledVector(up,ref.skel?-.95:-2);
    }

    detachBody(member,v,gentle){
        const {kind,ref}=member;
        this.heldActors.delete(member.id);
        if(kind==='resident'&&ref.rig.limp){
            ref.rig.limp.levTarget=null;
            ref.rig.limp.doll.push(v.x,v.y,v.z);
        }
        if(kind==='pig'){
            ref.levitated=false;
            ref.vel.copy(v);
            ref.state='ko';
        }
        if(kind==='undead')ref.massLift=false;
        if(kind==='me')this.victimRelease(v,gentle);
        if(gentle)return;
        const floor=this.api.liftFloor(member.pos.x,member.pos.z,member.pos.y+.5);
        const hp=fallDamage(member.pos.y-floor-1);
        if(hp>0&&(kind==='pig'||kind==='resident')){
            this.falling ||= [];
            this.falling.push({member,hp});
        }
    }

    victimPose(p){
        const {api}=this, player=api.player();
        const rig=api.rig();
        if(!rig)return;
        if(!rig.limp)api.fall(player,new Vector3(),0);
        const limp=rig.limp;
        if(!limp)return;
        limp.recovering=false;
        limp.doll.goal=limp.doll.rise=null;
        limp.levTarget ||= {joint:P.SHL,position:p.clone()};
        limp.levTarget.position.copy(p);
        this.victim={p:p.clone()};
    }

    victimRelease(v,gentle=false){
        if(!this.victim)return;
        const rig=this.api.rig();
        if(rig?.limp){
            rig.limp.levTarget=null;
            rig.limp.doll.push(v.x,v.y,v.z);
        }
        if(!gentle){
            const {p}=this.victim,floor=this.api.liftFloor(p.x,p.z,p.y+.55);
            this.victimFall=fallDamage(p.y-floor-1.25);
        }
        this.victim=null;
    }

    takeItem(run,entry){
        const id=entry.item.uid||entry;
        if(!run.swarm.add(id,entry.model.position))return;
        entry.massLift=true;
        entry.body=null;
        run.objects.set(entry,id);
    }

    stepItems(run,dt,body){
        const hand=run.o,d=run.d,sim=run.swarm,api=this.api,S=this.spells;
        const listed=this.items().filter(x=>!run.objects.has(x.entry));
        const pick=aimedAt(listed,hand,d);
        const chosen=pick&&listed.find(item=>item.id===pick.id)?.entry;
        if(chosen&&sim.size<SWARM.MAX_ITEMS&&!S._worldHit(hand,chosen.model.position,0)){
            if(run.aimed!==chosen){run.aimed=chosen;run.aimedAt=this.clock;}
            else if(this.clock-run.aimedAt>=SWARM.DWELL)this.takeItem(run,chosen);
        }else run.aimed=null;
        const a=Math.atan2(hand.x-body.x,hand.z-body.z);
        const omega=run.handAngle==null?0:Math.atan2(Math.sin(a-run.handAngle),Math.cos(a-run.handAngle))/dt;
        run.handAngle=a;
        sim.mode=run.control.next(sim.mode,omega/(2*Math.PI),dt);
        const head=hand.clone().addScaledVector(d,SWARM.HOLD);
        const world={head,body:body.clone().addScaledVector(up,1),omega,wandYaw:Math.atan2(d.x,d.z),
            floorY:(x,z,y)=>api.liftFloor(x,z,y),blocked:(x,y,z)=>api.wallWorld.blocked(x,y,z),
            bodies:S._targets().filter(t=>this.id(t)!==run.by).map(t=>({id:this.id(t),kind:t.kind,x:t.c.x,y:t.c.y,z:t.c.z,r:t.r,t})),dir:d};
        const events=sim.step(dt,world);
        for(const [item,id] of run.objects){
            const actor=sim.members.find(m=>m.id===id);
            if(actor)item.model.position.set(actor.x,actor.y,actor.z);
        }
        for(const event of events){
            if(event.type==='hit')this.hurt(event.body.t,hitDamage(1,Math.hypot(event.v?.x||0,event.v?.y||0,event.v?.z||0)||12),d,run.by);
            if(event.type==='land'){
                const entry=[...run.objects.keys()].find(item=>run.objects.get(item)===event.m.id);
                if(entry)this.dropItem(run,entry,new Vector3());
            }
        }
    }

    dropItem(run,entry,v){
        run.swarm.remove(run.objects.get(entry));
        run.objects.delete(entry);
        delete entry.massLift;
        entry.body=new RigidProp(entry.model,{vel:v.clone()});
    }

    attack(){
        const run=this.mine;
        if(run?.kind!=='items')return false;
        if(this.api.net()?.isClient)this.api.net().send({t:'opmasslift',mode:'attack',id:run.id});
        else run.swarm.launch({dir:run.d});
        return true;
    }

    shield(){
        const run=this.mine;
        if(run?.kind!=='items')return false;
        if(this.api.net()?.isClient)this.api.net().send({t:'opmasslift',mode:'shield',id:run.id});
        else this.setShield(run);
        return true;
    }

    setShield(run){
        if(run.swarm?.size>=SWARM.SHIELD_MIN)run.swarm.mode=run.swarm.mode==='shield'?'train':'shield';
    }

    makeProp(run){
        const {desc,kind}=run,api=this.api;
        if(kind==='house'||kind==='wall')return api.liftStructure(desc);
        const model=new Group();
        model.position.copy(desc.p);
        if(kind==='tree'){
            const look=api.treeLook(desc.tree,0);
            if(!look)return null;
            model.add(...look.trunk,...look.crown);
            api.treeAwake(desc.tree);
        }
        const rock=new Mesh(new IcosahedronGeometry(1,2),new MeshStandardMaterial({color:0x544233,roughness:.98}));
        rock.scale.set(kind==='tree'?1.35:1.55,.70,kind==='tree'?1.35:1.42);
        rock.position.y=-.25;
        rock.castShadow=rock.receiveShadow=true;
        model.add(rock);
        const scene=api.scene;
        scene.add(model);
        api.dent(desc.p.x,desc.p.z,kind==='tree'?1.65:2.15,kind==='tree' ? .62 : 1.16,desc.p.y);
        return {model,radius:kind==='tree'?1.15:1.5,height:kind==='tree'?5:1,remove(){
            model.removeFromParent();
            rock.geometry.dispose();
            rock.material.dispose();
            for(const child of model.children)if(child.userData.aliveShared)child.dispose?.();
        }};
    }

    uproot(run){
        run.asset=this.makeProp(run);
        if(!run.asset){this.finish(run);return;}
        run.stage='hold';
        run.freed=this.clock;
        this.spells.flash(run.pos,0xbb9aff,1.2,.26);
        if(run.kind==='house')for(const t of this.spells._targets()){
            const {x,y,z}=t.c,p=run.pos;
            if(this.id(t)!==run.by&&!this.heldActors.has(this.id(t))&&
                Math.abs(x-p.x)<run.asset.radius&&Math.abs(z-p.z)<run.asset.radius&&y>=p.y&&y<p.y+run.asset.height){
                this.attachBody(run,t);
            }
        }
        const {p:point,...desc}=run.desc;
        this.api.net()?.send({t:'opmasslift',mode:'up',by:run.by,id:run.id,desc,p:point.toArray()});
    }

    move(run,dt){
        const {api,spells:S}=this,body=S._bodyOf(run.by);
        if(!body||this.clock-run.last>3||api.remotes().get(run.by)?.dead){this.beginDrop(run,false);return;}
        if(run.stage==='rooted'){
            wiggleStep(run.work,this.hand(run.o,run.d,body),this.clock,dt);
            if(tearReady(run.work,run.need))this.uproot(run);
            return;
        }
        if(run.kind==='items'){this.stepItems(run,dt,body);return;}
        const dir=applyAimOffset(steadyDir(run.steady,run.d.clone(),dt),run.offset,new Vector3());
        run.offset.dp*=Math.exp(-dt*.9);
        const wanted=run.o.clone().addScaledVector(dir,run.reach);
        wanted.y=Math.max(wanted.y+(run.asset?1.4:1.9),api.liftFloor(wanted.x,wanted.z,run.pos.y+.75)+1.4);
        const next=run.pos.clone().lerp(wanted,1-Math.exp(-dt*LEV_MAX.FOLLOW));
        const radius=run.asset?run.asset.radius*.3:.10;
        const clearance=run.asset?radius+.62:.55;
        const chest=run.pos.clone().addScaledVector(up,clearance);
        const trace=S._worldHit(chest,next.clone().addScaledVector(up,clearance),radius,false,run);
        if(!trace){
            run.v.copy(next).sub(run.pos).multiplyScalar(1/dt);
            run.pos.copy(next);
        }
        if(run.asset){
            run.asset.model.position.copy(run.pos);
            const swing=throwOf(run.hist,this.clock,run.o,this.clock-run.freed);
            if(swing)this.beginDrop(run,false,swing);
        }
        for(const member of run.members)this.moveBody(run,member,dt);
    }

    beginDrop(run,gentle,throwVelocity=null){
        if(run.stage==='drop')return;
        if(run.stage==='rooted'||run.kind==='items'||run.kind==='group'&&!gentle){this.finish(run,gentle);return;}
        if(run.kind==='group'){run.stage='lower';run.gentle=true;return;}
        run.stage='drop';
        run.gentle=gentle;
        run.high=run.pos.y;
        run.v.copy(throwVelocity||run.v).clampLength(0,25);
        if(gentle)run.v.set(0,-LEV_MAX.LOWER,0);
    }

    drop(run,dt){
        const {api,spells:S}=this;
        if(!run.gentle)run.v.y-=dt*LEV_MAX.G;
        const p=run.pos,next=p.clone().addScaledVector(run.v,dt);
        const trace=S._worldHit(p.clone().addScaledVector(up,.4),next.clone().addScaledVector(up,.4),0,false,run);
        const floor=api.liftFloor(next.x,next.z,p.y+.65);
        if(trace||next.y<=floor){
            if(!trace)p.set(next.x,floor,next.z);
            if(!run.gentle)this.crush(run,Math.max(0,run.high-p.y));
            this.finish(run,run.gentle,true);
            return;
        }
        run.pos.copy(next);
        if(run.asset)run.asset.model.position.copy(next);
        for(const member of run.members)this.moveBody(run,member,dt);
    }

    lower(run,dt){
        const api=this.api;
        let done=true;
        for(const m of run.members){
            const p=m.pos,floor=api.liftFloor(p.x,p.z,p.y+.65);
            const target=floor+1.10;
            m.delta.set(p.x-run.pos.x,Math.max(target,p.y-dt*LEV_MAX.LOWER*1.4)-run.pos.y,p.z-run.pos.z);
            this.moveBody(run,m,dt);
            if(p.y>target+.16)done=false;
        }
        if(done)this.finish(run,true);
    }

    crush(run,height){
        const S=this.spells, p=run.pos;
        const radius=run.asset.radius+.80;
        const damage=crushDamage(run.kind,height);
        for(const body of S._targets()){
            const direction=body.c.clone().sub(p), r=direction.setY(0).length();
            if(r<=radius&&Math.abs(body.c.y-p.y)<3&&!S._shieldHit(p,body.c,run.by,true,false,s=>s.sphere||s.gods)) {
                this.hurt(body,damage,direction.normalize(),run.by);
            }
        }
        S.flash(p.clone().addScaledVector(up,.25),0xb49267,1.45,.19);
        S.sound('heavy',p,.8,0xc19d67);
    }

    hurt(t,hp,d,by){
        const {spells:S,api}=this;
        if(t.kind==='me')S.hurtMe('SwordStrike',d,by,{hp,push:4,up:1});
        else if(t.npc)api.village()?.hit(t.npc,hp,d,by,{push:4,up:1});
        else if(t.pg){
            t.pg.hp=(t.pg.hp??20)-hp;
            if(t.pg.hp<=0){t.pg.dead=true;t.pg.ko=1e9;t.pg.deadAt=performance.now();}
        }else api.net()?.send({t:'opmasslift',mode:'hit',who:t.id,hp,d:d.toArray(),by});
    }

    settle(run,gentle){
        const {desc,pos}=run,api=this.api;
        if(run.kind==='tree'){
            if(gentle)this.plant(desc.tree,pos);
            else {
                this.planted.delete(desc.tree);
                const yaw=Math.atan2(run.v.x,run.v.z);
                this.spells.alive?.layTree(desc.tree,pos,yaw);
            }
        }else if(run.kind==='earth')api.dent(pos.x,pos.z,1.8,gentle?-.68:-.32,pos.y);
        else run.asset?.settle?.(pos,gentle);
    }

    finish(run,gentle=false,landed=false,publish=true){
        this.runs.delete(run.by);
        const v=gentle?new Vector3():run.v.clone().clampLength(0,9);
        if(landed&&run.asset)this.settle(run,gentle);
        run.asset?.remove();
        for(const member of run.members)this.detachBody(member,v,gentle);
        for(const entry of run.objects.keys())this.dropItem(run,entry,v);
        if(!publish)return;
        const net=this.api.net();
        for(const member of run.members)if(member.kind==='friend')net?.send({t:'opmasslift',mode:'free',who:member.id,v:v.toArray(),gentle});
        net?.send({t:'opmasslift',mode:'end',by:run.by,id:run.id,landed,gentle,p:run.pos.toArray(),v:v.toArray()});
    }

    boxes(run){
        if(!run.asset)return [];
        const {pos:p,asset}=run;
        return [new Box3(new Vector3(p.x-asset.radius,p.y-.38,p.z-asset.radius),
            new Vector3(p.x+asset.radius,p.y+asset.height,p.z+asset.radius))];
    }

    floor(x,y,z,base){
        for(const run of this.runs.values())for(const {min,max} of this.boxes(run)){
            if(x>=min.x&&x<=max.x&&z>=min.z&&z<=max.z&&max.y<=y+.34)base=Math.max(base,max.y);
        }
        return base;
    }

    blocks(x,y,z,height){
        for(const run of this.runs.values())for(const {min,max} of this.boxes(run)){
            if(x>min.x-.23&&x<max.x+.23&&z>min.z-.23&&z<max.z+.23&&y+.08<max.y&&y+height>min.y)return true;
        }
        return false;
    }

    trace(a,b,r,except){
        let hit=null;
        const ray=new Ray(a,b.clone().sub(a).normalize()),length=a.distanceTo(b),point=new Vector3();
        if(length<1e-5)return null;
        const probe=(bounds,run,kind)=>{
            if(!ray.intersectBox(bounds.expandByScalar(r),point))return;
            const t=point.distanceTo(a)/length;
            if(t>1||hit&&hit.t<t)return;
            hit={t,p:point.clone(),n:a.clone().sub(point).normalize(),kind,mass:run};
        };
        for(const run of this.runs.values()){
            if(run===except)continue;
            for(const bounds of this.boxes(run))probe(bounds,run,'lifted');
            if(run.swarm?.wallUp())for(const m of run.swarm.members)if(!m.fly&&!m.out){
                probe(new Box3(new Vector3(m.x-.42,m.y-.42,m.z-.42),new Vector3(m.x+.42,m.y+.42,m.z+.42)),run,'swarmWall');
            }
        }
        return hit;
    }

    absorb(run,point,spell){
        const body=this.spells._bodyOf(run.by);
        if(body)run.swarm?.absorb(point.x-body.x,point.z-body.z,absorbOf(spell));
    }

    release(gentle=false){
        const net=this.api.net(),run=this.mine;
        if(!run||run.stopping||run.stage==='drop'||run.stage==='lower')return;
        if(net?.isClient){run.stopping=true;net.send({t:'opmasslift',mode:'stop',id:run.id,gentle});}
        else this.beginDrop(run,gentle);
    }

    update(dt){
        const {api,spells:S}=this,net=api.net();
        this.clock+=dt;
        if(this.pending&&(!net?.isClient||this.clock>this.pending.expires))this.refund();
        const own=this.mine;
        if(own&&!own.stopping&&own.stage!=='drop'&&own.stage!=='lower'){
            const cost=(LEV_MAX.DRAIN+(own.kind==='items'?swarmDrain(own.swarm?.size??own.objects.size):0))*dt;
            if(!S.noHarm)S.mana=Math.max(0,S.mana-cost);
            if(S.me.dead||S.me.stun>0||(!S.noHarm&&S.mana<=0)){this.release();}
            else {
                const {o,d}=S.aim(false);
                if(net?.isClient){
                    if(this.clock>=own.sent){
                        own.sent=this.clock+.10;
                        net.send({t:'opmasslift',mode:'aim',id:own.id,o:o.toArray(),d:d.toArray()});
                    }
                }else {own.o=o;own.d=d;own.last=this.clock;}
            }
        }
        for(const run of this.runs.values()){
            if(net?.isClient){
                if(run.to&&run.asset){
                    run.pos.lerp(run.to,1-Math.exp(-dt*10));
                    run.asset.model.position.copy(run.pos);
                }
                continue;
            }
            if(run.stage==='lower')this.lower(run,dt);
            else if(run.stage==='drop')this.drop(run,dt);
            else this.move(run,dt);
            if(this.runs.has(run.by)&&net?.isHost&&this.clock>=run.sent){
                run.sent=this.clock+.1;
                net.send({t:'opmasslift',mode:'pose',by:run.by,id:run.id,p:run.pos.toArray(),stage:run.stage});
                for(const m of run.members)if(m.kind==='friend')net.send({t:'opmasslift',mode:'victim',who:m.id,p:m.pos.toArray()});
                for(const [entry] of run.objects)net.send({t:'opmasslift',mode:'thing',by:run.by,id:run.id,uid:entry.item.uid,p:entry.model.position.toArray()});
            }
        }
        if(this.victimFall&&api.player().grounded){
            S._damage(this.victimFall,null);
            this.victimFall=0;
        }
        this.falling=this.falling?.filter(({member,hp})=>{
            const pos=member.ref.pos,floor=api.liftFloor(pos.x,pos.z,pos.y+.55);
            if(pos.y-floor>.15)return true;
            const t=member.kind==='resident'?{npc:member.ref}:{pg:member.ref};
            this.hurt(t,hp,new Vector3(0,0,1),member.id);
            return false;
        });
    }

    refund(){
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
    }

    receive(m,net){
        const {spells:S,api}=this;
        if(net.isHost){
            const run=this.runs.get(m.from), body=S._bodyOf(m.from);
            if(m.mode==='stop'&&run?.id===m.id)this.beginDrop(run,m.gentle===true);
            if(m.mode==='attack'&&run?.id===m.id)run.swarm?.launch({dir:run.d});
            if(m.mode==='shield'&&run?.id===m.id)this.setShield(run);
            if(!body||!api.remotes().get(m.from)?.target||!vector(m.o)||!unit(m.d))return;
            const o=new Vector3(...m.o),d=new Vector3(...m.d);
            if(o.distanceToSquared(body)>16)return;
            if(m.mode==='aim'&&run?.id===m.id){run.o=o;run.d=d;run.last=this.clock;}
            if(m.mode==='ask'&&!run&&Number.isSafeInteger(m.id)){
                const desc=this.pick(o,d,m.from);
                if(desc)this.start(m.from,m.id,desc,o,d);
                else net.sendTo(m.from,{t:'opmasslift',from:'H',mode:'reject',id:m.id});
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
        if(m.mode==='plant'&&Number.isInteger(m.tree)&&vector(m.p))this.plant(m.tree,new Vector3(...m.p));
        if(m.who===S._myId()){
            if(m.mode==='victim'&&vector(m.p))this.victimPose(new Vector3(...m.p));
            if(m.mode==='free'&&vector(m.v))this.victimRelease(new Vector3(...m.v),m.gentle===true);
            if(m.mode==='hit'&&vector(m.d)&&m.hp>0&&m.hp<=35)S.hurtMe('SwordStrike',new Vector3(...m.d),m.by,{hp:m.hp,push:4,up:1});
        }
        if(m.mode==='start'&&vector(m.p)&&!this.runs.has(m.by)){
            const run={by:m.by,id:m.id,kind:m.kind,stage:'hold',pos:new Vector3(...m.p),v:new Vector3(),sent:0,at:this.clock,
                members:[],objects:new Map()};
            this.runs.set(m.by,run);
            if(!m.sync)this.beginEffects(run);
        }
        const run=this.runs.get(m.by);
        if(!run||run.id!==m.id)return;
        if(m.mode==='up'&&vector(m.p)){
            run.desc={...m.desc,p:new Vector3(...m.p)};
            run.asset=this.makeProp(run);
        }
        if(m.mode==='pose'&&vector(m.p)){(run.to ||= new Vector3()).fromArray(m.p);run.stage=m.stage;}
        if(m.mode==='thing'&&vector(m.p)){
            const entry=api.inventory()?.loose.find(t=>t.item.uid===m.uid);
            if(entry){entry.massLift=true;entry.body=null;entry.model.position.fromArray(m.p);run.objects.set(entry,m.uid);}
        }
        if(m.mode==='end'&&vector(m.p)&&vector(m.v)){
            run.pos.fromArray(m.p);
            run.v.fromArray(m.v);
            for(const entry of run.objects.keys()){
                delete entry.massLift;
                entry.body=new RigidProp(entry.model,{vel:run.v.clone()});
            }
            run.objects.clear();
            this.finish(run,m.gentle===true,m.landed===true,false);
        }
    }

    plant(tree,position){
        this.api.treePlant(tree,position);
        this.planted.set(tree,position.toArray());
    }

    snapshot(){
        const plants=new Map(this.planted);
        for(const run of this.runs.values())if(run.kind==='tree'&&run.asset)plants.set(run.desc.tree,run.pos.toArray());
        return [...plants];
    }

    restore(plants){
        for(const [tree,point] of plants||[])if(Number.isInteger(tree)&&vector(point))this.plant(tree,new Vector3(...point));
    }

    sync(id,net){
        for(const [tree,p] of this.planted)net.sendTo(id,{t:'opmasslift',from:'H',mode:'plant',tree,p});
        for(const run of this.runs.values()){
            net.sendTo(id,{t:'opmasslift',from:'H',mode:'start',by:run.by,id:run.id,kind:run.kind,p:run.pos.toArray(),sync:true});
            if(run.asset){
                const {p,...desc}=run.desc;
                net.sendTo(id,{t:'opmasslift',from:'H',mode:'up',by:run.by,id:run.id,desc,p:p.toArray()});
            }
        }
    }

    disconnect(){
        if(this.pending)this.refund();
        for(const run of this.runs.values())this.finish(run,false,false,false);
        this.victimRelease(new Vector3(),true);
    }
}
