import { Mesh, SphereGeometry, Vector3 } from 'three';
import { createWaterMaterial } from '../src/fx/WaterMaterial.js';
import { aimOffset, applyAimOffset, steadyDir } from '../src/game/AimHold.js';
import { sharpJerk } from '../src/game/Jerk.js';
import { elementK } from '../src/game/HeroElement.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { FIRE_MAXIMA, VORTEX, bubbleFit, bubbleRadius } from '../src/game/WaterVortex.js';
import { P as Joint } from '../src/game/Ragdoll.js';

const up = new Vector3(0,1,0);
const vector = v => Array.isArray(v) && v.length===3 && v.every(Number.isFinite);
const unit = v => vector(v) && Math.abs(v.reduce((n,x)=>n+x*x,0)-1)<.045;
const smooth = n => n*n*(3-2*n);
const stable = room => room === 'liquid' || room === 'ice';
const pack = p => p.toArray().map(v=>Math.round(v*100)/100);

export class OpushkaVortexBubble {
    constructor(vortex) {
        this.vortex=vortex;
        this.spells=vortex.spells;
        this.api=vortex.api;
        this.balls=new Map();
        this.remoteLate=new Map();
        this.geo=new SphereGeometry(1,32,20);
        this.water=createWaterMaterial();
        this.ice=createWaterMaterial({ice:true});
    }

    get clock() { return this.vortex.clock; }

    trap(who=this.spells._myId()) {
        return [...this.balls.values()].find(b=>b.target===who&&stable(b.phase));
    }

    mine() {
        const me=this.spells._myId();
        return [...this.balls.values()].find(b=>b.by===me&&b.phase==='liquid');
    }

    open() {
        const net=this.api.net(),me=this.spells._myId();
        const entries=net?.isClient?this.vortex.views:this.vortex.shots;
        if(net?.isClient){
            if((this.remoteLate.get(me)??0)>this.clock)return true;
        }else if(this.vortex.recent.has(me))return true;
        const gather=net?.isClient?this.vortex.views.get(me+':'+this.vortex.mine?.id)?.phase==='gather':this.vortex.mine?.phase==='gather';
        return gather||[...entries.values()].some(s=>s.by===me&&!s.bubbled&&(s.phase==='fly'||s.phase==='cling'));
    }

    say(mode) {
        const {spells:S,api}=this,by=S._myId(),net=api.net();
        if(mode==='bubble'&&!this.open()||(mode==='freeze'||mode==='stop')&&!this.mine())return false;
        if(mode==='freeze'){
            if(this.pending)return true;
            const b=this.mine(),cost=S.noHarm?0:SPELL_COST.Frozen*elementK(api.element(),'Frozen');
            if(S.mana<cost){api.hud('Для Frozen нужно '+cost+' маны');return true;}
            S.mana-=cost;
            if(net?.isClient){
                this.pending={key:b.key,cost,until:this.clock+4};
                this.send({mode,key:b.key});
            }else if(this.freeze(b))S._succeeded('Ice');
            return true;
        }
        if(net?.isClient)this.send({mode});
        else this.order(by,mode);
        return true;
    }

    order(by,mode) {
        if(mode==='stop'){
            for(const ball of this.balls.values())if(ball.by===by&&ball.phase==='liquid')this.remove(ball);
            return;
        }
        const {vortex:V}=this,run=V.runs.get(by);
        let armed=false;
        if(run?.phase==='gather'){run.bubble=true;armed=true;}
        for(const s of V.shots.values()){
            if(s.by!==by||s.bubbled)continue;
            if(s.phase==='fly'){s.bubble=true;armed=true;}
            if(s.phase==='cling'){this.create(s);armed=true;}
        }
        if(!armed&&V.recent.has(by))this.create(V.recent.get(by));
    }

    create(shot) {
        if(shot.bubbled||this.balls.size>=12)return;
        shot.bubbled=true;
        this.vortex.recent.delete(shot.by);
        const candidates=this.vortex.targets();
        const t=shot.target&&candidates.find(t=>this.vortex.id(t)===shot.target);
        const target=t&&!t.snowman&&!this.trap(shot.target)&&!this.spells.massLevitation?.heldActors.has(shot.target)?shot.target:null;
        const home=target?t.c.clone():shot.p.clone();
        const radius=target?bubbleFit(shot.volume,(t.h||1)*.5,t.r):bubbleRadius(shot.volume);
        const body={key:shot.key,by:shot.by,target,kind:target?t.kind:null,
            home,position:home.clone(),radius,r:.48,t:0,phase:'liquid',ageIce:0,damage:0,grip:null};
        this.install(body);
        if(shot.by===this.spells._myId())this.api.hud('Вода собирается в пузырь');
        this.publish();
    }

    install(b) {
        b.mesh=new Mesh(this.geo,b.phase==='ice'?this.ice:this.water);
        b.mesh.position.copy(b.position);
        b.mesh.scale.setScalar(Math.max(.04,b.r*.25));
        b.mesh.renderOrder=3;
        this.api.scene.add(b.mesh);
        this.balls.set(b.key,b);
        if(b.target===this.spells._myId()){
            const S=this.spells;
            S.releaseLift();
            S.flySpell?.flight.land('stunned');
            S.airVortex?.stop('hurt');
            S.waterball?.drop();
            this.vortex.command('stop');
            this.api.hud(b.phase==='ice'?'Пузырь замёрз. Используйте Fire Maxima':
                'Вы в водяном пузыре. Разведите руки буквой T и примените Protection Maxima');
        }
    }

    freeze(b) {
        if(b.phase!=='liquid')return false;
        b.phase='ice';
        b.r=Math.max(b.r,b.radius*.9);
        this.spells.sound('freeze',b.position,.7);
        if(b.target===this.spells._myId())this.api.hud('Пузырь замёрз. Используйте Fire Maxima');
        this.publish();
        return true;
    }

    iceBodies() { return [...this.balls.values()].filter(b=>b.phase==='ice'); }

    meltWithin(point,radius) {
        if(this.api.net()?.isClient)return false;
        let melted=false;
        for(const b of this.balls.values()){
            if(b.phase!=='ice'||point.distanceToSquared(b.position)>(radius+b.r)**2)continue;
            this.release(b);
            b.phase='melt';
            b.meltAt=this.clock;
            this.spells.flash(b.position,0xffc456,3,.46);
            melted=true;
        }
        if(melted)this.publish();
        return melted;
    }

    remove(b,publish=true) {
        this.release(b);
        b.mesh.removeFromParent();
        this.balls.delete(b.key);
        this.vortex.effect(b.position,12,'fall',false);
        if(publish)this.publish();
    }

    release(b) {
        if(b.body?.npc){
            const npc=b.body.npc;
            if(npc.rig.limp?.levTarget===b.anchor)npc.rig.limp.levTarget=null;
        }
        if(b.body?.pg)b.body.pg.levitated=false;
        if(b.target===this.spells._myId())this.api.player().vy=0;
        b.body=null;
    }

    holdPlayer(p,dt) {
        const b=this.trap();
        if(!b||this.spells.me.dead)return false;
        const dest=b.position.clone().addScaledVector(up,-.92);
        p.pos.lerp(dest,1-Math.exp(-dt*13));
        p.vel.set(0,0,0);
        p.vy=p.jumpPrep=0;
        p.grounded=p.swimming=p.flying=false;
        p.fallTop=p.fallEntry=null;
        return true;
    }

    holdActor(b,t,dt) {
        if(!t?.npc&&!t?.pg)return;
        if(!b.body){
            b.body=t;
            if(t.npc&&!t.npc.rig.limp)this.api.fallResident(t.npc,new Vector3(),0);
        }
        if(t.npc){
            const npc=t.npc,limp=npc.rig.limp;
            npc.down=Math.max(npc.down||0,.30);
            if(limp){
                limp.recovering=false;
                limp.doll.goal=limp.doll.rise=null;
                b.anchor||={joint:Joint.SHL,position:new Vector3()};
                b.anchor.position.copy(b.position);
                limp.levTarget=b.anchor;
            }
        }else{
            t.pg.levitated=true;
            t.pg.vel.set(0,0,0);
            t.pg.ko=Math.max(t.pg.ko||0,.3);
            t.pg.pos.lerp(b.position.clone().addScaledVector(up,-.45),1-Math.exp(-dt*12));
        }
    }

    steer(b,dt) {
        const floor=this.api.liftFloor(b.position.x,b.position.z,b.position.y+1);
        const want=b.home.clone();
        const growing=Math.min(1,b.t/VORTEX.BUBBLE_FORM);
        want.y=Math.max(b.home.y,floor+b.radius+VORTEX.BUBBLE_LIFT)*smooth(growing)+b.home.y*(1-smooth(growing));
        const me=this.spells._myId();
        const aim=b.by===me?this.vortex.grip():b.aim&&this.clock-b.aim.at<.40?b.aim:null;
        if(growing>=1&&aim){
            const to=b.position.clone().sub(aim.p),distance=to.length();
            if(!b.grip&&!b.thrown&&distance<40&&distance>.4&&(!b.held||to.angleTo(aim.d)<VORTEX.BUBBLE_GRAB)){
                b.grip={distance:Math.max(b.r+1.5,distance),offset:aimOffset(aim.d,to),age:0,aim:{}};
                b.held=true;
            }
            if(b.grip){
                b.grip.age+=dt;
                const d=aim.d.clone(),hand=aim.relative||aim.p;
                const journal=b.jerk||=[];
                journal.push({t:this.clock,x:hand.x,y:hand.y,z:hand.z,world:aim.p.clone()});
                while(journal.length>1&&journal[0].t<this.clock-.45)journal.shift();
                if(journal.length>4&&b.grip.age>.6&&sharpJerk(journal)){
                    const start=journal[0],end=journal.at(-1);
                    b.thrown=end.world.clone().sub(start.world)
                        .multiplyScalar(1.5/Math.max(.07,end.t-start.t)).clampLength(0,18);
                    b.grip=null;
                    b.jerk=[];
                }else{
                    steadyDir(b.grip.aim,d,dt);
                    const blend=Math.exp(-dt*.6);
                    b.grip.offset.dp*=blend;
                    b.grip.offset.dy*=blend;
                    want.copy(aim.p).addScaledVector(applyAimOffset(d,b.grip.offset,new Vector3()),b.grip.distance);
                }
            }
        }else if(b.grip){b.grip=null;b.home.copy(b.position);}
        if(b.thrown){
            want.copy(b.position).addScaledVector(b.thrown,dt);
            b.thrown.multiplyScalar(Math.exp(-dt*1.5));
            if(b.thrown.length()<.30){b.thrown=null;b.home.copy(want);}
        }
        const top=this.api.liftFloor(want.x,want.z,want.y+1);
        want.y=Math.max(want.y,top+b.r*.84);
        const delta=want.sub(b.position);
        if(b.grip)delta.multiplyScalar(1-Math.exp(-dt*3.5));
        const next=b.position.clone().add(delta.clampLength(0,VORTEX.BUBBLE_SPEED*dt));
        if(!this.spells._worldHit(b.position,next,.05)){
            b.position.copy(next);
            if(b.grip)b.home.copy(next);
        }

    }

    cold(b) {
        const {api,spells:S}=this;
        const hp=VORTEX.COLD_DPS+VORTEX.AIR_DPS,target=b.target;
        if(!target)return;
        if(target===S._myId())S._damage(hp,b.by);
        else if(b.body?.npc)api.village().hit(b.body.npc,hp,new Vector3(),b.by);
        else if(b.body?.pg){
            const pg=b.body.pg;
            pg.hp=(pg.hp??20)-hp;
            if(pg.hp<=0){pg.dead=true;pg.ko=1e9;pg.deadAt=performance.now();}
        }else this.api.net()?.sendTo(target,{t:'opvortexbubble',from:'H',mode:'cold',by:b.by,key:b.key});
    }

    step(b,dt,targets) {
        if(b.phase==='melt'){
            if(this.clock-b.meltAt>=FIRE_MAXIMA.MELT_TIME)this.remove(b);
            return;
        }
        const subject=b.target&&targets.find(t=>this.vortex.id(t)===b.target);
        if(b.target&&!subject){this.remove(b);return;}
        b.t+=dt;
        if(b.phase==='liquid'){
            const growing=smooth(Math.min(1,b.t/VORTEX.BUBBLE_FORM));
            b.r=.48+(b.radius-.48)*(1-(1-growing)**2);
            if(b.t>VORTEX.BUBBLE_LIFE||this.spells.shields.some(sh=>sh.by===b.target&&sh.name==='ProtectionMaxima'&&!sh.dead)){
                this.remove(b);return;
            }
        }else{
            b.ageIce+=dt;
            b.damage+=dt;
            if(b.damage>=1){b.damage-=1;this.cold(b);}
            if(b.ageIce>VORTEX.ICE_LIFE){this.remove(b);return;}
        }
        this.steer(b,dt);
        this.holdActor(b,subject,dt);
    }

    update(dt) {
        const {api,spells:S}=this,net=api.net();
        this.water.userData.uniforms.uTime.value+=dt;
        if(this.pending&&(!net?.isClient||this.pending.until<=this.clock))this.refund();
        if(net?.isClient){
            const own=[...this.balls.values()].filter(b=>b.by===S._myId()&&stable(b.phase));
            const g=own.length&&this.vortex.grip();
            if(g&&this.clock>=(this.nextAim??0)){
                this.nextAim=this.clock+.075;
                this.send({mode:'aim',p:pack(g.p),d:g.d.toArray(),hand:g.relative.toArray()});
            }
            for(const b of this.balls.values())if(b.to)b.position.lerp(b.to,1-Math.exp(-dt*16));
        }else if(this.balls.size){
            const targets=this.vortex.targets();
            for(const b of this.balls.values())this.step(b,dt,targets);
            if(net?.isHost&&this.clock>=(this.nextView??0))this.publish();
        }

    }

    render(b,dt) {
        b.mesh.position.copy(b.position);
        let radius=b.r;
        if(b.phase==='liquid'){
            const k=Math.min(1,b.t/VORTEX.BUBBLE_FORM);
            radius*=.15+.85*smooth(k);
            b.mesh.material=this.water;
            if(k<1){
                const path=[];
                for(let j=0;j<=24;j++){
                    const a=j/24*6+this.clock*7;
                    const y=(j/12-1)*b.r*.72;
                    const radius=b.r*Math.sqrt(Math.max(.12,1-(y/b.r)**2));
                    path.push({x:b.position.x+radius*Math.cos(a),y:b.position.y+y,z:b.position.z+radius*Math.sin(a)});
                }
                this.vortex.flow.tube(path,.095,{speed:7,foam:.32});
            }
        }else if(b.phase==='ice')b.mesh.material=this.ice;
        else{
            const k=Math.min(1,(this.clock-b.meltAt)/FIRE_MAXIMA.MELT_TIME);
            radius*=1-k*k;
            b.mesh.material=k>.45?this.water:this.ice;
            if(Math.random()<dt*14)this.spells.smoke.spawn(b.position.clone().addScaledVector(up,radius*.6),
                new Vector3(0,1.3,0),0xeaf4ff,.16,.7,{grow:.8,alpha:.45});
        }
        b.mesh.scale.setScalar(Math.max(.04,radius));
    }

    send(data) { this.api.net()?.send({t:'opvortexbubble',...data}); }

    state() {
        return {t:'opvortexbubble',from:'H',mode:'view',balls:[...this.balls.values()].map(b=>({
            key:b.key,by:b.by,target:b.target,r:b.r,radius:b.radius,t:b.t,phase:b.phase,p:pack(b.position),
            melt:b.phase==='melt'?this.clock-b.meltAt:0,
        }))};
    }

    publish() {
        const net=this.api.net();
        if(!net?.isHost)return;
        this.nextView=this.clock+.11;
        net.send(this.state());
    }

    sync(id,net) { if(this.balls.size)net.sendTo(id,this.state()); }

    see(list) {
        if(!Array.isArray(list))return;
        const seen=new Set(),me=this.spells._myId();
        for(const entry of list.slice(0,12)){
            const {key,by,target,p,r,radius,t,phase,melt}=entry||{};
            if(typeof key!=='string'||typeof by!=='string'||target!=null&&typeof target!=='string'||!vector(p)||
                ![radius,r,t,melt].every(Number.isFinite)||radius<.4||radius>3.3||r<.1||r>3.3||!stable(phase)&&phase!=='melt')continue;
            seen.add(key);
            const at=new Vector3(...p);
            let b=this.balls.get(key);
            if(!b){
                b={key,by,target,position:at.clone(),radius,r,t,phase,meltAt:this.clock-melt};
                this.install(b);
            }else{
                if(b.target===me&&phase==='ice'&&b.phase==='liquid')this.api.hud('Пузырь замёрз. Используйте Fire Maxima');
                if(phase==='melt'&&b.phase!=='melt')this.release(b);
                Object.assign(b,{r,t,phase,meltAt:this.clock-melt});
            }
            b.to=at;
        }
        for(const [key,b] of this.balls)if(!seen.has(key))this.remove(b,false);
    }

    message(m,net) {
        const {spells:S,api}=this;
        if(net.isHost){
            const body=api.remotes().get(m.from);
            if(!body?.target||body.dead)return;
            if(m.mode==='bubble'||m.mode==='stop')this.order(m.from,m.mode);
            if(m.mode==='freeze'&&typeof m.key==='string'){
                const ball=this.balls.get(m.key);
                const ok=ball?.by===m.from&&this.freeze(ball);
                net.sendTo(m.from,{t:'opvortexbubble',from:'H',mode:'frozen',key:m.key,ok:!!ok});
            }
            if(m.mode==='aim'&&vector(m.p)&&unit(m.d)&&vector(m.hand)){
                const p=new Vector3(...m.p),d=new Vector3(...m.d),relative=new Vector3(...m.hand);
                if(p.distanceToSquared(body.P.pos)>16||relative.lengthSq()>16)return;
                for(const b of this.balls.values())if(b.by===m.from&&stable(b.phase))b.aim={p,d,relative,at:this.clock};
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='view')this.see(m.balls);
        if(m.mode==='frozen'&&this.pending?.key===m.key){
            if(m.ok){this.pending=null;S._succeeded('Ice');}
            else this.refund();
        }
        if(m.mode==='cold'&&this.trap()?.key===m.key&&this.trap().phase==='ice')S._damage(VORTEX.COLD_DPS+VORTEX.AIR_DPS,m.by);
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
    }

    disconnect() {
        if(this.pending)this.refund();
        for(const b of this.balls.values())this.remove(b,false);
        this.remoteLate.clear();
    }
}
