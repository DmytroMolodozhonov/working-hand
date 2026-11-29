import { Vector3 } from 'three';
import { OpushkaVortexBubble } from './opushka-vortex-bubble.js';
import { WaterFlow, WaterSpray } from '../src/fx/WaterFlow.js';
import { elementK, resistsWaterPush } from '../src/game/HeroElement.js';
import { VORTEX, SwingMeter, drainRate, flightSpeed, layerRadius, layersOf, pushOf, turnWater } from '../src/game/WaterVortex.js';

const name = 'WaterVortex';
const up = new Vector3(0, 1, 0);
const tau = Math.PI * 2;
const vector = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const unit = a => vector(a) && Math.abs(a.reduce((n,v)=>n+v*v,0)-1) < .045;
const prec = n => Math.round(n * 100) / 100;
const pack = v => v.toArray().map(prec);

function turnToward(direction, want, limit) {
    const angle = direction.angleTo(want);
    if (angle < .001 || angle >= 1.2) return 0;
    const axis = new Vector3().crossVectors(direction,want).normalize();
    const step = Math.min(angle,limit);
    direction.applyAxisAngle(axis,step).normalize();
    return step;
}

export class OpushkaWaterVortex {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.runs = new Map();
        this.shots = new Map();
        this.recent = new Map();
        this.views = new Map();
        this.clock = 0;
        this.nextSend = 0;
        this.flow = new WaterFlow(this.api.scene,{maxVerts:16000,radial:8});
        this.spray = new WaterSpray(this.api.scene,640);
        this.bubbles=new OpushkaVortexBubble(this);
    }

    get mine() { return this.runs.get(this.spells._myId()) || this.local; }

    grip() {
        const {api,spells:S}=this;
        const side = api.wandHand();
        const held = api.wandHeld();
        if (!held && !S.noHarm && api.element() !== 'water') return null;
        const hand = (held ? [side] : [side,side === 'R' ? 'L' : 'R']).find(s=>api.armRaised(s)!==false);
        if (!hand) return null;
        const g = S.waterGrip(hand);
        if (!g) return null;
        const relative = g.relative || g.d.clone().multiplyScalar(.76).addScaledVector(up,1.1);
        return {...g,relative};
    }

    source(o,d,by) {
        const {api,spells:S}=this, end=o.clone().addScaledVector(d,16);
        const traced=S._worldHit(o,end,.015,true);
        if(traced?.kind==='water'&&!S._shieldHit(o,traced.p,by,true))return traced.p;
        if(o.y<=0&&api.waterAt(o.x,o.z)&&o.y>api.groundH(o.x,o.z))return new Vector3(o.x,0,o.z);
        if(d.y<-.05){
            for(let i=1;i<12;i++){
                const spot=o.clone().addScaledVector(d,i);
                if(traced && traced.t*16<i)break;
                if(spot.y<-.12||spot.y>3.5||!api.waterAt(spot.x,spot.z))continue;
                spot.y=.005;
                if(!S._worldHit(o,spot,.015)&&!S._shieldHit(o,spot,by,true))return spot;
            }
        }
        return api.waterFromAir?.(o,d)||null;
    }

    cast() {
        const {spells:S,api}=this, by=S._myId(), net=api.net();
        if(this.mine||this.pending||[...S.clashes.values()].some(c=>c.a.by===by||c.b.by===by))return;
        const g=this.grip();
        if(!g){api.hud('Поднимите палочку и укажите на воду');return;}
        const source=this.source(g.p,g.d,by);
        if(!source){api.hud('Для Water Vortex укажите на воду');return;}
        const factor=elementK(api.element(),name),cost=S.noHarm?0:VORTEX.COST*factor;
        if(S.mana<cost){api.hud('Для Water Vortex нужно '+cost+' маны');return;}
        S.mana-=cost;
        S.noteInvisibleAction(by);
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost,factor,until:this.clock+4};
            net.send({t:'opwatervortex',mode:'ask',id,p:pack(g.p),d:g.d.toArray(),hand:g.relative.toArray()});
        }else this.start(by,id,g.p,g.d,g.relative,source,factor);
        api.hud('Вращайте кистью. Направьте струю рукой или скажите «Атак»');
    }

    start(by,id,p,d,hand,source,factor=1) {
        this.runs.set(by,{by,id,p,d,hand,source,factor,at:this.clock,heard:this.clock,volume:0,angle:0,
            spin:.6,still:0,idle:0,phase:'call',meter:new SwingMeter()});
        if(by!==this.spells._myId())this.sendTo(by,{mode:'accepted',id});
        this.effect(source,1.5,'rise');
        this.report();
    }

    sendTo(by,data) { this.api.net()?.sendTo(by,{t:'opwatervortex',from:'H',...data}); }

    command(mode) {
        const net=this.api.net(),by=this.spells._myId(),run=this.mine;
        if(!run)return false;
        if(net?.isClient){
            const grip=this.grip();
            net.send({t:'opwatervortex',mode,id:run.id,p:grip&&pack(grip.p),d:grip?.d.toArray(),hand:grip?.relative.toArray()});
            if(mode==='stop')this.local=null;
        }else if(mode==='attack'){
            const g=this.grip();
            if(g)Object.assign(run,{p:g.p,d:g.d,hand:g.relative});
            this.launch(run);
        }else this.endRun(run);
        return true;
    }

    consume(by) {
        const run=this.runs.get(by);
        if(!run)return false;
        this.runs.delete(by);
        if(by!==this.spells._myId())this.sendTo(by,{mode:'ended',id:run.id});
        this.report();
        return true;
    }

    endRun(run,reason) {
        this.runs.delete(run.by);
        if(run.by===this.spells._myId()){if(reason)this.api.hud(reason);}
        else this.sendTo(run.by,{mode:'ended',id:run.id,reason});
        if(run.volume>0)this.effect(this.spells._bodyOf(run.by) || run.source,run.volume,'fall');
        this.report();
    }

    gather(run,dt) {
        const {spells:S,api}=this, body=S._bodyOf(run.by);
        if(!body||this.clock-run.heard>1.2||api.remotes().get(run.by)?.dead){
            this.endRun(run);return;
        }
        const turns=run.meter.push(this.clock,run.hand),speed=run.meter.speed,rate=run.meter.rate;
        if(run.phase==='call'){
            if(run.meter.turns>=VORTEX.START_TURNS){
                run.phase='gather';
                run.volume=Math.min(VORTEX.MAX_VOLUME,turnWater(speed)*run.meter.turns);
            }else if(this.clock-run.at>VORTEX.START_TIME)this.endRun(run,'Вода опала. Начните вращать кистью в первые три секунды');
            return;
        }
        run.feed=turns>0&&run.source.distanceTo(body)<VORTEX.SOURCE&&run.volume<VORTEX.MAX_VOLUME;
        if(run.feed)run.volume=Math.min(VORTEX.MAX_VOLUME,run.volume+turns*turnWater(speed));
        run.spin+=(Math.max(.5,rate*tau*1.1)-run.spin)*Math.min(1,dt*(1.2+2.5*speed));
        run.angle+=run.spin*dt;
        const change=run.lastDir?.angleTo(run.d)/dt||0;
        run.lastDir=run.d.clone();
        run.still=rate<.15&&speed<.6&&change<1.2&&run.d.y>-.85?run.still+dt:0;
        run.idle=run.feed?0:run.idle+dt;
        if(run.still>=VORTEX.AIM_STILL&&run.volume>=VORTEX.MIN_LAUNCH)this.launch(run);
        else if(run.idle>VORTEX.IDLE_END)this.endRun(run,'Водоворот распался');
    }

    launch(run) {
        const S=this.spells;
        if(run.volume<VORTEX.MIN_LAUNCH){
            if(run.by===S._myId())this.api.hud('Покрутите рукой, чтобы набрать больше воды');
            else this.sendTo(run.by,{mode:'hint',id:run.id});
            return;
        }
        const body=S._bodyOf(run.by);
        if(!body){this.endRun(run);return;}
        const origin=body.clone().addScaledVector(up,.95),d=run.d.clone(),p=run.p.clone();
        const cross=d.dot(p.clone().sub(origin));
        if(cross<.28)p.addScaledVector(d,.28-cross);
        const key=run.by+':'+run.id, targets=this.targets();
        let aim, best=Infinity;
        for(const target of targets){
            if(this.id(target)===run.by)continue;
            const delta=target.c.clone().sub(p),range=delta.length(),angle=d.angleTo(delta),rank=range+angle*50;
            if(range>.3&&range<VORTEX.RANGE&&angle<VORTEX.HOME_CONE&&rank<best&&!S._worldHit(p,target.c,0)){
                aim=this.id(target);best=rank;
            }
        }
        const shot={key,by:run.by,id:run.id,p,d,aim,handDir:d.clone(),source:origin,at:this.clock,
            volume:run.volume,remaining:run.volume,distance:0,bend:0,phase:'fly',angle:run.angle,factor:run.factor,bubble:!!run.bubble};
        this.shots.set(key,shot);
        this.runs.delete(run.by);
        if(run.by!==S._myId())this.sendTo(run.by,{mode:'launched',id:run.id});
        S.sound('gust',p,.8);
        // The first segment includes the gap between the player and the raised hand.
        this.sweep(shot,origin,p,targets);
        this.report();
    }

    id(t) { return t.kind==='me'?this.spells._myId():t.id??'pig:'+t.i; }

    targets() { return this.spells._targets().concat(this.spells.snowman?.targets()||[]); }

    advance(shot,dt,targets) {
        const age=this.clock-shot.at;
        shot.remaining=Math.max(0,shot.remaining-dt*drainRate(shot.volume,age));
        const body=this.spells._bodyOf(shot.by);
        if(body)shot.source.copy(body).addScaledVector(up,.95);
        if(shot.phase==='cling'){
            const subject=targets.find(t=>this.id(t)===shot.target);
            if(subject)shot.p.copy(subject.c);
            if(this.clock-shot.hitAt>=VORTEX.CLING)this.endShot(shot,'hit');
            return;
        }
        turnToward(shot.d,shot.handDir,VORTEX.STEER*dt);
        const directed=targets.find(t=>this.id(t)===shot.aim);
        if(directed&&shot.bend<VORTEX.BEND){
            const want=directed.c.clone().sub(shot.p).normalize();
            shot.bend+=turnToward(shot.d,want,Math.min(VORTEX.TURN*dt,VORTEX.BEND-shot.bend));
        }
        const distance=Math.min(VORTEX.RANGE-shot.distance,flightSpeed(age)*dt);
        const target=shot.p.clone().addScaledVector(shot.d,distance);
        this.sweep(shot,shot.p,target,targets);
        shot.distance+=distance;
        if(shot.phase==='fly'&&shot.distance>=VORTEX.RANGE-.001)this.endShot(shot,'range');
    }

    sweep(shot,a,b,targets) {
        const S=this.spells,r=.36+.04*Math.sqrt(shot.volume);
        a=a.clone();
        const wall=S._worldHit(a,b,r*.5,true);
        const magic=S._shieldHit(a,b,shot.by,true);
        const earth=S.groundVortex?.shieldHit(a,b,shot.by,r);
        const shield=[magic,earth].filter(Boolean).sort((u,v)=>u.t-v.t)[0];
        let at=Math.min(wall?.t??1,shield?.t??1),victim,guarded=null;
        for(const t of targets){
            const id=this.id(t);
            if(id===shot.by)continue;
            const f=S.bodySegment(a,b,t,r);
            if(f===null||f>=at)continue;
            // A thick stream overlaps the body before its centre reaches a personal shield.
            const guard=S._shieldHit(a,t.c,shot.by,true,false,sh=>sh.by===id);
            guarded=guard?a.clone().lerp(t.c,guard.t):null;
            at=f;
            victim=guard?null:t;
        }
        const end=guarded||a.clone().lerp(b,at);
        shot.p.copy(end);
        this.wetPath(a,end,r);
        if(victim){this.hit(shot,victim);return;}
        if(guarded||shield&&shield.t<=at){
            if(!guarded&&shield===earth)S.groundVortex.block(earth,name,end);
            this.endShot(shot,'shield');
        }else if(wall&&wall.t<=at)this.endShot(shot,'wall');
    }

    wetPath(a,b,r) {
        const span=b.clone().sub(a),spanSq=span.lengthSq();
        this.spells.extinguishWhere(point=>{
            const offset=point.clone().sub(a);
            const t=spanSq>0?Math.min(1,Math.max(0,offset.dot(span)/spanSq)):0;
            return offset.addScaledVector(span,-t).lengthSq()<r*r;
        });
    }

    hit(shot,victim) {
        const {spells:S,api}=this, id=this.id(victim), me=S._myId();
        shot.phase='cling';shot.target=id;shot.hitAt=this.clock;
        this.effect(shot.p,shot.volume,'hit');
        if(shot.by===me)S._succeeded(name);
        else this.sendTo(shot.by,{mode:'award',id:shot.id});
        const force=pushOf(shot.volume);
        const dir=shot.d.clone().setY(0);
        if(dir.lengthSq()<.001)dir.z=1;
        dir.normalize();
        if(victim.kind==='me')this.pushMe(dir,force,shot.by);
        else if(victim.kind==='friend')this.sendTo(id,{mode:'push',by:shot.by,dir:dir.toArray(),volume:shot.volume});
        else if(victim.kind==='resident')api.village().hit(victim.npc,0,dir,shot.by,{
            push:force.speed*.7,up:force.knock?6:3.5,stun:force.knock?2.5:.8,hostile:true,
        });
        else if(victim.kind==='pig'){
            victim.pg.vel.addScaledVector(dir,force.speed).setY(force.knock?6:3.5);
            victim.pg.ko=Math.max(victim.pg.ko||0,force.knock?2.5:.8);
            victim.pg.state='ko';
        }else if(victim.snowman)S.snowman.hit(victim.snowman,name,0,dir.multiplyScalar(force.speed).setY(3));
        if(shot.bubble)this.bubbles.create(shot);
    }

    pushMe(dir,force,by) {
        const {spells:S,api}=this;
        S.burning.delete(S._myId());
        S.me.burn=0;
        if(resistsWaterPush(api.element(),name))return;
        const p=api.player(),knock=force.knock&&!p.flying;
        if(knock)S.hurtMe(name,dir,by,{hp:0,push:force.speed,up:5,stun:1.4});
        else{
            const pass=S.godsShield.hit(name,dir);
            if(pass<=0)return;
            p.vel.addScaledVector(dir,force.speed*pass);
            p.vy=Math.max(p.vy,3*pass);
            p.grounded=false;
        }
    }

    endShot(shot,why) {
        this.shots.delete(shot.key);
        if(why!=='shield'&&!shot.bubbled){
            if(shot.bubble)this.bubbles.create(shot);
            else this.recent.set(shot.by,{...shot,until:this.clock+VORTEX.BUBBLE_LATE});
        }
        this.effect(shot.p,shot.volume,'fall');
        if(shot.by!==this.spells._myId())this.sendTo(shot.by,{mode:'ended',id:shot.id});
        this.report();
    }

    effect(p,volume,kind,broadcast=true) {
        const count=Math.round(Math.min(50,8+volume*1.5));
        this.spray.burst(p.x,p.y+.04,p.z,count,kind==='rise'?1.4:3.3,kind==='rise'?2.5:3.4,.08);
        this.spells.sound('splash',p,kind==='rise'?.45:.72);
        if(broadcast)this.api.net()?.send({t:'opwatervortex',from:'H',mode:'effect',p:pack(p),volume,kind});
    }

    update(dt) {
        const {spells:S,api}=this,net=api.net(),me=S._myId();
        this.clock+=dt;
        if(this.pending&&(!net?.isClient||this.clock>this.pending.until))this.refund();
        const active=this.mine;
        const flyingLocal=net?.isClient?this.localShot:[...this.shots.values()].find(f=>f.by===me);
        const holdingBubble=this.bubbles.mine();
        const concentrating=!!active||(flyingLocal?.remaining??0)>.05||!!holdingBubble;
        const aim=(active||flyingLocal)&&this.grip();
        if(active&&(!aim||S.me.dead||S.me.stun>0||S.me.frozen>0||api.rig()?.limp))this.command('stop');
        else if(aim&&net?.isClient&&this.clock>=(this.nextAim??0)){
            this.nextAim=this.clock+.045;
            net.send({t:'opwatervortex',mode:'aim',id:(active||flyingLocal).id,p:pack(aim.p),d:aim.d.toArray(),hand:aim.relative.toArray()});
        }else if(aim&&!net?.isClient){
            if(active)Object.assign(active,{p:aim.p,d:aim.d,hand:aim.relative,heard:this.clock});
            if(flyingLocal)flyingLocal.handDir.copy(aim.d);
        }
        if(concentrating&&!S.noHarm){
            const factor=(active||flyingLocal)?.factor??elementK(api.element(),name);
            S.mana=Math.max(0,S.mana-dt*VORTEX.MANA_DRAIN*factor);
            if(S.mana===0){
                this.command('stop');
                if(holdingBubble)this.bubbles.say('stop');
                if(flyingLocal){
                    if(net?.isClient)net.send({t:'opwatervortex',mode:'drained',id:flyingLocal.id});
                    else this.drainFlight(flyingLocal);
                }
            }
        }
        if(!net?.isClient){
            for(const run of this.runs.values())this.gather(run,dt);
            if(this.shots.size){
                const targets=this.targets();
                for(const shot of this.shots.values())this.advance(shot,dt,targets);
            }
            if((this.runs.size||this.shots.size)&&this.clock>=this.nextSend)this.report();
        }
        for(const [by,entry] of this.recent)if(entry.until<=this.clock)this.recent.delete(by);
        this.bubbles.update(dt);
        this.draw(dt,net?.isClient);
        return concentrating;
    }

    drainFlight(shot) {
        if(shot.remaining<=.05)return;
        this.effect(shot.source,shot.remaining,'fall');
        shot.remaining=0;
    }

    draw(dt,remote) {
        const {flow,api}=this;
        flow.begin(dt);
        const rings=(center,volume,angle)=>{
            layersOf(volume).forEach((fill,i)=>{
                const r=layerRadius(i),n=Math.max(8,Math.ceil(21*fill)),full=fill>.998,span=tau*fill;
                const head=angle*(1-i*.065)+i*1.72,points=[];
                for(let j=0;j<=n;j++){
                    if(full&&j===n)break;
                    const a=head-j/n*span;
                    points.push({x:center.x+r*Math.cos(a),y:center.y-.43+.44*(i%3)+.13*Math.sin(a*3-angle),z:center.z+r*Math.sin(a)});
                }
                if(ptsWithin(points,api.camera.position))flow.tube(points,.18+.013*Math.sqrt(volume),{
                    speed:5.3,foam:.18,closed:full,ends:full?undefined:'both',
                });
            });
        };
        const rows=remote?this.views.values():[...this.runs.values(),...this.shots.values()];
        for(const v of rows){
            if(remote){
                if(v.to)v.p.lerp(v.to,1-Math.exp(-dt*19));
                v.angle+=dt*(v.spin??.6);
            }
            if(v.phase==='call')continue;
            if(v.phase==='gather'){
                const center=this.spells._bodyOf(v.by)?.clone().addScaledVector(up,.95);
                if(!center||center.distanceToSquared(api.camera.position)>100**2)continue;
                rings(center,v.volume,v.angle);
                if(v.feed){
                    const r=layerRadius(0),a=v.angle;
                    const to=center.clone().add(new Vector3(r*Math.cos(a),-.38,r*Math.sin(a)));
                    flow.stream(v.source,to,.13,{lift:.28,strands:1,speed:5.8,foam:.17});
                }
            }else{
                if(v.p.distanceToSquared(api.camera.position)>115**2)continue;
                if(v.remaining>.15)rings(v.source,v.remaining,v.angle+this.clock*2);
                if(remote&&v.visualLast)this.wetPath(v.visualLast,v.p,.4);
                if(remote)v.visualLast=v.p.clone();
                const start=v.p.clone().addScaledVector(v.d,-Math.max(.45,Math.min(v.distance||.45,4+v.volume*.05)));
                if(!this.spells._worldHit(start,v.p,0))flow.stream(start,v.p,.29+.016*Math.sqrt(v.volume),
                    {lift:.12,strands:2,speed:14,foam:.35,wave:.12});
            }
        }
        for(const b of this.bubbles.balls.values())this.bubbles.render(b,dt);
        flow.end();
        this.spray.update(dt,api.camera);
    }

    state() {
        const entries=[...this.runs.values()].map(run=>({
            by:run.by,id:run.id,phase:run.phase,source:pack(run.source),volume:prec(run.volume),
            angle:prec(run.angle),spin:prec(run.spin),feed:!!run.feed,
        }));
        for(const s of this.shots.values())entries.push({by:s.by,id:s.id,phase:s.phase,
            p:pack(s.p),d:s.d.toArray(),source:pack(s.source),volume:prec(s.volume),remaining:prec(s.remaining),
            distance:prec(s.distance),angle:prec(s.angle),bubbled:!!s.bubbled});
        const late=[...this.recent].map(([by,s])=>[by,prec(Math.max(0,s.until-this.clock))]);
        return {t:'opwatervortex',from:'H',mode:'view',entries,late};
    }

    report() {
        const net=this.api.net();
        if(!net?.isHost)return;
        this.nextSend=this.clock+.10;
        net.send(this.state());
    }

    sync(id,net) { if(this.runs.size||this.shots.size)net.sendTo(id,this.state()); }

    see(entries) {
        if(!Array.isArray(entries))return;
        const previous=this.views,me=this.spells._myId();
        this.views=new Map();
        for(const e of entries.slice(0,20)){
            if(!e||typeof e.by!=='string'||!Number.isSafeInteger(e.id)||!vector(e.source)||
                !Number.isFinite(e.volume)||e.volume<0||e.volume>VORTEX.MAX_VOLUME||!Number.isFinite(e.angle))continue;
            const key=e.by+':'+e.id;
            const v={...e,source:new Vector3(...e.source)};
            if(e.phase==='fly'||e.phase==='cling'){
                if(!vector(e.p)||!unit(e.d)||!Number.isFinite(e.remaining)||!Number.isFinite(e.distance))continue;
                v.to=new Vector3(...e.p);
                v.p=previous.get(key)?.p||v.to.clone();
                v.visualLast=previous.get(key)?.visualLast;
                v.d=new Vector3(...e.d);
                if(e.by===me&&this.localShot?.id===e.id)this.localShot.remaining=e.remaining;
            }else if(e.phase!=='call'&&e.phase!=='gather')continue;
            this.views.set(key,v);
        }
    }

    message(m,net) {
        const {api,spells:S}=this;
        if(net.isHost){
            const remote=api.remotes().get(m.from);
            if(!remote?.target||remote.dead||!Number.isSafeInteger(m.id))return;
            const run=this.runs.get(m.from),shot=this.shots.get(m.from+':'+m.id);
            if(m.mode==='stop'&&run?.id===m.id){this.endRun(run);return;}
            if(m.mode==='drained'&&shot){this.drainFlight(shot);return;}
            if(!vector(m.p)||!unit(m.d)||!vector(m.hand)||
                m.hand.reduce((sum,n)=>sum+n*n,0)>16)return;
            const p=new Vector3(...m.p),d=new Vector3(...m.d),hand=new Vector3(...m.hand);
            if(p.distanceToSquared(remote.P.pos)>16)return;
            if(m.mode==='ask'&&!run){
                const src=this.source(p,d,m.from);
                if(src&&this.runs.size<8&&this.shots.size<12)this.start(m.from,m.id,p,d,hand,src);
                else this.sendTo(m.from,{mode:'reject',id:m.id});
            }else if(m.mode==='aim'||m.mode==='attack'){
                if(run?.id===m.id){
                    Object.assign(run,{p,d,hand,heard:this.clock});
                    if(m.mode==='attack')this.launch(run);
                }else if(shot&&m.mode==='aim')shot.handDir.copy(d);
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='view'){
            this.see(m.entries);
            this.bubbles.remoteLate.clear();
            if(Array.isArray(m.late))for(const row of m.late.slice(0,12)){
                if(Array.isArray(row)&&typeof row[0]==='string'&&Number.isFinite(row[1])&&row[1]>=0&&row[1]<=VORTEX.BUBBLE_LATE)
                    this.bubbles.remoteLate.set(row[0],this.clock+row[1]);
            }
        }
        if(m.mode==='effect'&&vector(m.p)&&Number.isFinite(m.volume)&&m.volume>=0&&m.volume<=VORTEX.MAX_VOLUME){
            const p=new Vector3(...m.p);
            if(m.kind==='hit')this.wetPath(p,p,.85);
            this.effect(p,m.volume,m.kind,false);
        }
        if(m.mode==='accepted'&&this.pending?.id===m.id){
            this.local={id:m.id,factor:this.pending.factor};
            this.pending=null;
        }
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
        if(m.mode==='launched'&&this.local?.id===m.id){
            this.localShot={...this.local,remaining:1};
            this.local=null;
        }
        if(m.mode==='ended'){
            if(this.local?.id===m.id){this.local=null;if(m.reason)api.hud(m.reason);}
            if(this.localShot?.id===m.id)this.localShot=null;
        }
        if(m.mode==='hint'&&this.local?.id===m.id)api.hud('Покрутите рукой, чтобы набрать больше воды');
        if(m.mode==='award')S._succeeded(name);
        if(m.mode==='push'&&unit(m.dir)&&m.volume>=VORTEX.MIN_LAUNCH&&m.volume<=VORTEX.MAX_VOLUME){
            this.pushMe(new Vector3(...m.dir),pushOf(m.volume),m.by);
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
    }

    disconnect() {
        if(this.pending)this.refund();
        this.local=this.localShot=null;
        this.views.clear();
        this.bubbles.disconnect();
    }
}

function ptsWithin(points,camera) {
    return points.length>0&&camera.distanceToSquared(points[0])<100**2;
}
