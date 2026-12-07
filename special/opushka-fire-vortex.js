import { Vector3 } from 'three';
import { HELLFIRE as H, HELLFIRE_LITE as L, blazeRadius, blazeReach, hellfireBlock, hellfireDrain, inBlaze, inRing, leftStrength, ringSize } from '../src/game/Hellfire.js';
import { SwingMeter } from '../src/game/WaterVortex.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { elementK } from '../src/game/HeroElement.js';
import { addDark } from '../src/game/DarkMagic.js';
import { HELL, HellLedger, hellKill } from '../src/game/HellKills.js';
import { BURN } from '../src/game/Burning.js';
import { serpentDrainK } from '../src/game/FireSerpentRules.js';

const name=L.NAME, tau=Math.PI*2, up=new Vector3(0,1,0);
const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const unit=a=>vector(a)&&Math.abs(a.reduce((n,v)=>n+v*v,0)-1)<.045;
const pack=p=>p.toArray().map(n=>Math.round(n*1000)/1000);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

export class OpushkaFireVortex {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.runs=new Map();
        this.views=new Map();
        this.left=new Map();
        this.clock=0;
        this.puff=0;
        this.number=0;
        this.hellLedger=new HellLedger();
        this.hellHits=new Map();
    }

    get mine() { return this.runs.get(this.spells._myId())||this.local; }

    serpentSource() {
        if(this.mine?.spell!==H.NAME)return null;
        const fire=this.runs.get(this.spells._myId())||this.views.get(this.spells._myId());
        return fire&&{c:fire.center,k:fire.mix,d:fire.aim?.d||this.grip()?.d||new Vector3(0,0,1)};
    }

    grip() {
        const {spells:S,api}=this;
        const side=api.wandHand(),held=api.wandHeld();
        if(!held&&!S.noHarm&&api.element()!=='fire')return null;
        const hand=(held?[side]:[side,side==='R'?'L':'R']).find(s=>api.armRaised(s)!==false);
        const g=hand&&S.waterGrip(hand);
        if(!g)return null;
        const relative=g.relative||g.d.clone().multiplyScalar(.80).addScaledVector(up,1.12);
        const other=api.armsLive()?S.waterGrip(hand==='R'?'L':'R'):null;
        const stretch=api.armsLive()&&g.relative?clamp((Math.hypot(g.relative.x,g.relative.y-1.35,g.relative.z)-.29)/.53,0,1):.46;
        return {p:g.p,d:g.d,relative,stretch,spread:other?g.p.distanceTo(other.p):null};
    }

    cast(spell=name) {
        const {spells:S,api}=this,net=api.net(),by=S._myId();
        if(this.mine||this.pending||S.waterVortex.mine||S.groundVortex.mine)return;
        if([...S.clashes.values()].some(c=>c.a.by===by||c.b.by===by))return;
        const aim=this.grip(),full=spell===H.NAME;
        if(!aim){api.hud(full?'Для Hellfire нужна палочка в руке':'Поднимите палочку или свободную руку мага огня');return;}
        const gate=full?hellfireBlock({enabled:!S.noHarm,max:S.maxMana,mana:S.mana}):null;
        if(gate==='max'){api.hud('Для Hellfire нужно не менее 250 ячеек маны');return;}
        if(gate==='mana'){api.hud('Для Hellfire нужно 250 маны');return;}
        const k=elementK(api.element(),spell),cost=S.noHarm?0:SPELL_COST[spell]*k;
        if(S.mana<cost){api.hud(`Для ${full?'Hellfire':'Fire Vortex'} нужно ${cost} маны`);return;}
        S.mana-=cost;
        S.noteInvisibleAction(by);
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost,k,spell,until:this.clock+4};
            this.sendAim('start',id,aim,spell);
        }else this.start(by,id,aim,k,spell);
        api.hud('Огонь следует за рукой. Вращайте рукой, чтобы собрать кольцо');
    }

    sendAim(mode,id,g,spell) {
        this.api.net()?.send({t:'opfirevortex',mode,id,spell,p:pack(g.p),d:g.d.toArray(),
            hand:g.relative.toArray(),stretch:g.stretch,spread:g.spread});
    }

    start(by,id,aim,k=1,spell=name) {
        const body=this.spells._bodyOf(by);
        if(!body)return;
        const run={by,id,aim,k,spell,at:this.clock,heard:this.clock,body:body.clone(),center:aim.p.clone(),
            radius:.45,mix:0,rr:3,w:H.RING_W,h:H.RING_H,turns:0,circle:0,ringFor:0,angle:0,
            spin:1.5,meter:new SwingMeter(),doused:0,surge:0,tick:H.TICK,pushAt:0};
        run.center.copy(this.aimAt(run,H.REACH_MIN*(spell===name?L.REACH:1)));
        this.runs.set(by,run);
        if(by!==this.spells._myId())this.reply(by,{mode:'accepted',id});
        this.spells.flash(aim.p,0xffba62,2.2,.25);
        this.spells.sound('fireball',aim.p,.58);
        this.report();
    }

    aimAt(run,range) {
        const {p,d}=run.aim,S=this.spells,far=p.clone().addScaledVector(d,range);
        const wall=S._worldHit(p,far,0,true);
        run.wood=wall?.kind==='tree'&&!wall.tree.fell?{i:wall.tree.i,p:wall.p.clone().addScaledVector(d,-.18)}:null;
        if(wall)far.copy(wall.p).addScaledVector(d,-.18);
        const floor=this.api.liftFloor(far.x,far.z,far.y+.35);
        far.y=Math.max(far.y,floor+Math.min(1.1,run.radius*.55));
        return far;
    }

    stop() {
        const me=this.spells._myId(),run=this.mine,net=this.api.net();
        if(!run)return false;
        if(net?.isClient){net.send({t:'opfirevortex',mode:'stop',id:run.id});this.local=null;}
        else this.finish(this.runs.get(me),'stop');
        return true;
    }

    finish(run,why) {
        this.runs.delete(run.by);
        if(run.by!==this.spells._myId())this.reply(run.by,{mode:'ended',id:run.id,why});
        if(why==='water'||why==='wind'){
            this.steam(run.center);
            this.api.net()?.send({t:'opfirevortex',from:'H',mode:'steam',p:pack(run.center)});
        }else if(run.radius>=H.R_MIN){
            for(const p of this.sections(run,true))this.leave(run,p);
        }
        this.report();
    }

    sections(f,leaving=false) {
        const points=[];
        if(f.mix<.8)points.push(f.center);
        if(f.mix>.2){
            const n=clamp(Math.ceil(tau*f.rr/(leaving?5:2.9)),6,leaving?12:18);
            for(let i=0;i<n;i++){
                const a=f.angle+i*tau/n;
                points.push(f.body.clone().add(new Vector3(Math.cos(a)*f.rr,.25,Math.sin(a)*f.rr)));
            }
        }
        return points;
    }

    leave(run,point,tree=null) {
        const {api,spells:S}=this,p=point.clone();
        if(tree==null){
            const floor=api.liftFloor(p.x,p.z,p.y+.55);
            if(!Number.isFinite(floor)||p.y-floor>1.25||floor<.06&&api.waterAt(p.x,p.z))return false;
            p.y=floor+.11;
            if(S._worldHit(point,p,0)&&point.y>p.y+.18)return false;
        }
        if([...this.left.values()].some(f=>tree!=null?f.tree===tree:f.center.distanceToSquared(p)<.64))return false;
        const id=++this.number,r0=run.spell===name?Math.min(1.30,run.radius*.66):run.radius*.85;
        this.left.set(id,{id,by:run.by,spell:run.spell,tree,center:p,radius:r0,r0,at:this.clock,tick:H.TICK});
        if(this.left.size>H.LEFT_MAX)this.left.delete(this.left.keys().next().value);
        return true;
    }

    wet(run,points) {
        const {api,spells:S}=this;
        if(points.some(p=>api.waterAt(p.x,p.z)&&p.y-run.radius*.55<=.10))return 1.2;
        const water=([p,r])=>run.center.distanceToSquared(p)<(r+run.radius*.8)**2 ||
            run.mix>.2&&inRing(run.body,run.rr,p,r,run.w,run.h);
        const hand=S.waterball?.state;
        if(hand&&water([hand.pos,hand.radius]))return 1.7;
        for(const drop of S.waterball?.drops||[])if(!drop.frozen&&water([drop.pos,drop.radius]))return 1.7;
        return 0;
    }

    step(run,dt) {
        const {spells:S,api}=this,body=S._bodyOf(run.by),age=this.clock-run.at;
        if(!body||api.remotes().get(run.by)?.dead||this.clock-run.heard>H.STALE||age>H.MAX_LIFE){
            this.finish(run,'stop');return;
        }
        run.body.copy(body);
        const old=run.center.clone(),aim=run.aim;
        const lite=run.spell===name,reach=blazeReach(aim.stretch)*(lite?L.REACH:1);
        const target=this.aimAt(run,reach);
        const move=target.sub(run.center).multiplyScalar(1-Math.exp(-H.FOLLOW*dt)).clampLength(0,H.SPEED*dt);
        const next=run.center.clone().add(move),barrier=S._worldHit(run.center,next,0);
        if(!barrier)run.center.copy(next);
        else if(!S._worldHit(aim.p,next,0))run.center.copy(next);
        const speed=old.distanceTo(run.center)/Math.max(dt,.001);
        run.surge=Math.max(0,run.surge-dt);
        if(speed>H.SURGE_SPEED)run.surge=.38;
        const turns=run.meter.push(this.clock,aim.relative), rate=run.meter.rate;
        run.circle=run.circle*Math.exp(-dt/2)+turns;
        if(rate>H.RING_RATE&&run.meter.speed>.4&&(run.mix>.05||
            run.circle>=H.RING_START&&run.meter.speed>H.RING_START_SPEED))run.ringFor=H.RING_HOLD;
        else run.ringFor-=dt;
        run.mix=clamp(run.mix+(run.ringFor>0?H.RING_IN:-H.RING_OUT)*dt,0,1);
        if(run.ringFor>0&&run.mix>.3)run.turns+=turns;
        else if(run.mix===0)run.turns=0;
        run.spin+=(Math.max(.8,rate*tau)-run.spin)*Math.min(1,dt*3.2);
        run.angle+=run.spin*dt;
        const size=ringSize(run.radius,run.turns);
        Object.assign(run,{rr:size.rr,w:size.w,h:size.h});
        run.doused=Math.max(0,run.doused-dt);
        if(this.wet(run,this.sections(run))){
            run.radius=Math.max(0,run.radius-H.QUENCH*1.2*dt);
            if(this.clock>=(run.steamAt??0)){run.steamAt=this.clock+.2;this.steam(run.center);}
            if(run.radius<H.R_MIN&&age>.6){this.finish(run,'water');return;}
        }else if(!run.doused){
            run.radius+=(blazeRadius(age,aim.spread,lite)-run.radius)*Math.min(1,dt*(age<.4?6:1.6));
        }
        run.tick-=dt;
        if(run.tick<=0){run.tick+=H.TICK;this.burn(run,false);}
    }

    steam(point) {
        const S=this.spells;
        for(let i=0;i<6;i++)S.smoke.spawn(point,new Vector3((Math.random()-.5)*1.3,1.6+Math.random()*1.7,(Math.random()-.5)*1.3),
            0xdbe5eb,.18+Math.random()*.17,.7,{alpha:.45,grow:.9});
        S.sound('splash',point,.28);
    }

    contact(f,target,residual) {
        const me=this.spells._myId(),id=target.kind==='me'?me:target.id,p=target.c;
        let gap=Infinity,inside=false,from;
        if(residual||f.mix<.8){
            inside=inBlaze(f.center,f.radius,p,target.r);
            gap=p.distanceTo(f.center)-f.radius-target.r;
            from=f.center;
        }
        if(!residual&&f.mix>.2&&id!==f.by&&p.y>f.body.y-1.35&&p.y<f.body.y+f.h+.55){
            const r=Math.hypot(p.x-f.body.x,p.z-f.body.z),space=Math.abs(r-f.rr)-f.w*.5-target.r;
            const inFire=inRing(f.body,f.rr,p,target.r,f.w,f.h);
            if((inFire&&!inside)||space<gap){
                gap=space;inside=inFire;
                from=f.body.clone().lerp(p,f.rr/Math.max(.01,r)).setY(p.y);
            }
        }
        if(!from)return null;
        const edge=H.HEAT_R+H.HEAT_PER_R*f.radius;
        if(!inside&&gap>=edge||from.distanceToSquared(p)>.18&&this.spells._worldHit(from,p,0))return null;
        return {inside,from,heat:inside?1:clamp(1-Math.max(0,gap)/edge,0,1)};
    }

    burn(f,residual) {
        const {spells:S,api}=this,me=S._myId();
        const bodies=S._targets().concat(S.alive?.targets()||[],S.snowman?.targets()||[]);
        const by=f.by,spell=f.spell,full=spell===H.NAME;
        if(full&&!residual&&f.radius>=H.R_MIN&&S.wards?.list.size)S.wards.struck(f.center,f.radius,spell,by);
        if(full)S.bridge?.heat(f.center,Math.min(f.radius,8),residual?.7:2.4);
        let worked=!residual&&f.mix<.8&&f.wood&&f.radius>=H.R_MIN&&
            f.center.distanceToSquared(f.wood.p)<(f.radius+.3)**2&&this.leave(f,f.wood.p,f.wood.i);
        const canPush=!residual&&this.clock>=f.pushAt;
        if(canPush)f.pushAt=this.clock+H.PUSH_EVERY;
        for(const target of bodies){
            const subject=target.npc||target.pg;
            if(subject?.profile?.fireImmune||subject?.fireImmune||subject?.swimming||
               target.kind==='me'&&api.player().swimming)continue;
            const c=this.contact(f,target,residual);
            if(!c)continue;
            const who=target.kind==='me'?me:target.id;
            if(f.skipOwner&&who===by)continue;
            const shield=S._shieldHit(c.from,target.c,by,true,false,sh=>sh.by===who);
            const damage=(full?1:L.DMG)*(c.inside?H.CREATURE_DMG:H.HEAT_DMG*c.heat)*(shield?H.SHIELD:1)*
                (residual?leftStrength(this.clock-f.at):1);
            if(damage<=.025)continue;
            const dir=target.c.clone().sub(c.from).setY(0).normalize();
            const push=canPush&&(c.inside||c.heat>.5)?
                (f.surge>0?H.SURGE_PUSH:H.PUSH)*c.heat*(full?1:.55):0;
            if(target.kind==='me')this.hurt(spell,damage,dir,by,c.inside,push);
            else if(target.kind==='friend'){
                if(full){
                    let hits=this.hellHits.get(target.id);
                    if(!hits)this.hellHits.set(target.id,hits=new Map());
                    hits.set(by,this.clock+HELL.WINDOW/1000+(c.inside?BURN.TIME:0));
                }
                this.reply(target.id,{mode:'hurt',spell,by,hp:damage,d:pack(dir),inside:c.inside,push});
            }
            else if(target.npc){
                api.village().hit(target.npc,damage,dir,by,{push,up:push>0?.7:0,hostile:true});
                if(target.npc.dead&&full)this.credit(by,'v',target.npc.id);
                else if(c.inside)this.ignite(target,by,spell);
            }else if(target.pg){
                const p=target.pg;p.hp=(p.hp??20)-damage;
                if(p.hp<=0){p.dead=true;p.ko=1e9;p.state='ko';p.deadAt=performance.now();}
                else{
                    if(push>0){p.vel.addScaledVector(dir,push);p.ko=Math.max(p.ko||0,.52);p.state='ko';}
                    if(c.inside)this.ignite(target,by,spell);
                }
            }else if(target.undead)S.alive.hit(target.undead,full?H.NAME:'Inferno',damage);
            else if(target.snowman)S.snowman.hit(target.snowman,full?H.NAME:'Inferno',damage,dir.multiplyScalar(push));
            if(who!==by)worked=true;
        }
        if(worked&&!residual&&!f.worked){
            f.worked=true;
            if(by===me)S._succeeded(spell);
            else this.reply(by,{mode:'award',spell});
        }
    }

    ignite(target,by,spell) {
        const S=this.spells,current=S.burning.get(target.id??target.i??'me');
        if(!current||spell===H.NAME&&(current.spell!==H.NAME||current.by!==by))S.igniteBody(target,by,spell);
        else if(current.spell===spell&&current.by===by)current.time=BURN.TIME;
    }

    credit(by,kind,death) {
        if(this.api.net()?.isClient)return;
        hellKill(this.hellLedger,(owner,entry)=>{
            if(owner===this.spells._myId())addDark(this.spells.dark,entry.dark,'kill');
            else this.reply(owner,{mode:'dark',dark:entry.dark});
        },by,kind,null,death);
    }

    playerDeath(who,by,death,source) {
        const net=this.api.net();
        if(net?.isClient||source!==H.NAME||who===by||typeof by!=='string'||!Number.isSafeInteger(death)||death<1)return;
        if(who!==this.spells._myId()){
            const until=this.hellHits.get(who)?.get(by);
            if(until==null||this.clock>until)return;
            this.hellHits.delete(who);
        }
        this.credit(by,'p',who+':'+death);
    }

    hurt(spell,damage,direction,by,inside,push) {
        const {spells:S,api}=this;
        if(S.me.dead||api.player().swimming)return;
        if(S.me.frozen>0){S.me.frozen=0;S.iceMine.visible=false;S.sound('ice',api.player().pos,.35);}
        S.hurtMe(spell,direction,by,{hp:damage,push,up:push?1.2:0,cause:spell});
        if(inside&&!S.me.dead)this.ignite({kind:'me'},by,spell);
    }

    douse(hit,dt=0) {
        const remote=this.api.net()?.isClient;
        let any=false;
        for(const f of remote?this.views.values():this.runs.values()){
            if(!this.sections(f).some(point=>hit(point)))continue;
            any=true;
            if(remote)continue;
            f.radius=Math.max(0,f.radius-(dt>0?H.DOUSE_RATE*dt:H.DOUSE_KNOCK));
            f.doused=Math.max(f.doused,dt>0?.30:H.DOUSE_HOLD);
            if(f.radius<H.R_MIN)this.finish(f,'water');
        }
        for(const f of this.left.values()){
            if(!hit(f.center))continue;
            any=true;
            if(!remote){
                f.r0=Math.max(0,f.r0-(dt>0?H.DOUSE_RATE*1.5*dt:H.LEFT_KNOCK));
                this.steam(f.center);
                if(f.r0<.25)this.left.delete(f.id);
            }
        }
        if(any&&!remote)this.report();
        return any;
    }

    update(dt) {
        this.clock+=dt;
        const {spells:S,api}=this,net=api.net();
        if(this.pending&&(!net?.isClient||this.clock>this.pending.until))this.refund();
        const run=this.mine;
        if(run){
            const aim=this.grip(),drain=S.noHarm?0:hellfireDrain(dt)*(run.spell===name?L.DRAIN:serpentDrainK(S.fireSerpent?.alive))*run.k;
            if(S.me.dead||S.me.stun>0||S.me.frozen>0||!aim||!S.noHarm&&S.mana<=drain){
                if(!S.noHarm&&S.mana<=drain)S.mana=0;
                this.stop();
            }else{
                S.mana-=drain;
                if(!net?.isClient)Object.assign(run,{aim,heard:this.clock});
                else if(this.clock>=(this.nextAim??0)){
                    this.nextAim=this.clock+.065;
                    this.sendAim('aim',run.id,aim);
                }
            }
        }
        if(!net?.isClient){
            for(const f of this.runs.values())this.step(f,dt);
            for(const f of this.left.values()){
                const age=this.clock-f.at;
                if(age>=H.LEFT_LIFE+H.LEFT_FADE||api.waterAt(f.center.x,f.center.z)&&f.center.y<.20){
                    if(age>=H.LEFT_LIFE+H.LEFT_FADE&&f.tree!=null&&S.api.fell(f.tree,f.center.x,f.center.z,.25)){
                        net?.send({t:'opfirevortex',from:'H',mode:'fallen',tree:f.tree,p:pack(f.center)});
                    }
                    this.left.delete(f.id);
                    continue;
                }
                const wet=this.wet(f,[f.center]);
                if(wet)f.r0=Math.max(0,f.r0-H.QUENCH*wet*dt);
                f.radius=f.r0*leftStrength(age);
                if(f.r0<.25){this.left.delete(f.id);this.steam(f.center);continue;}
                if((f.tick-=dt)<=0){f.tick+=H.TICK;this.burn(f,true);}
            }
            const any=!!(this.runs.size||this.left.size);
            if((any||this.hadView)&&this.clock>=(this.nextView??0))this.report();
        }else for(const f of this.views.values()){
            f.center.lerp(f.to,1-Math.exp(-dt*13));
            f.angle+=f.spin*dt;
        }
        for(const [who,hits] of this.hellHits){
            for(const [by,until] of hits)if(this.clock>until)hits.delete(by);
            if(!hits.size)this.hellHits.delete(who);
        }
        this.puff+=dt;
        if(this.puff>=.043){
            this.puff%=.043;
            this.draw(net?.isClient);
        }
        return !!run;
    }

    draw(remote) {
        const camera=this.api.camera.position;
        for(const f of remote?this.views.values():this.runs.values()){
            if(camera.distanceToSquared(f.center)>100**2&&camera.distanceToSquared(f.body)>100**2)continue;
            if(f.mix<.88)this.plume(f.center,f.radius*(1-f.mix*.78),9);
            if(f.mix>.08){
                const n=clamp(Math.ceil(f.rr*3.5),10,30);
                for(let i=0;i<n;i++){
                    const a=f.angle+i*tau/n;
                    const at=f.body.clone().add(new Vector3(Math.cos(a)*f.rr,.28+.40*Math.sin(a*3+f.angle),Math.sin(a)*f.rr));
                    if(this.api.solid(at.x,at.y,at.z)>.02||this.api.waterAt(at.x,at.z)&&at.y<.1)continue;
                    this.plume(at,Math.min(1.35,f.w*.43)*f.mix,1);
                }
            }
        }
        for(const f of this.left.values())if(camera.distanceToSquared(f.center)<75**2)this.plume(f.center,f.radius*.75,2);
    }

    plume(point,r,n) {
        if(r<.06)return;
        const S=this.spells;
        for(let i=0;i<n;i++){
            const a=Math.random()*tau,d=Math.random()*r;
            const p=point.clone().add(new Vector3(Math.cos(a)*d,(Math.random()-.34)*r*.7,Math.sin(a)*d));
            const v=new Vector3((Math.random()-.5)*1.7,1.25+Math.random()*3.5,(Math.random()-.5)*1.7);
            S.glow.spawn(p,v,i%3===0?0xfff6d3:i%3===1?0xffb749:0xf66a27,
                r*(.12+Math.random()*.25),.32+Math.random()*.33,{drag:2.2,grav:-1.6,grow:.21});
        }
        if(n>4&&Math.random()<.65)S.smoke.spawn(point,new Vector3(0,1.5,0),0x66584b,r*.24,1.25,{alpha:.25,grow:.45});
    }

    reply(by,data) { this.api.net()?.sendTo(by,{t:'opfirevortex',from:'H',...data}); }

    snapshot() {
        const active=[...this.runs.values()].map(f=>[f.by,pack(f.center),pack(f.body),f.radius,f.mix,f.rr,f.w,f.h,f.angle,f.spin,f.spell]);
        const left=[...this.left.values()].map(f=>[f.id,pack(f.center),f.radius]);
        return {t:'opfirevortex',from:'H',mode:'view',active,left};
    }

    report() {
        const net=this.api.net();
        if(!net?.isHost)return;
        this.hadView=!!(this.runs.size||this.left.size);
        this.nextView=this.clock+H.SEND;
        net.send(this.snapshot());
    }

    sync(id,net) { if(this.runs.size||this.left.size)net.sendTo(id,this.snapshot()); }

    see(m) {
        if(!Array.isArray(m.active)||!Array.isArray(m.left))return;
        const before=this.views;
        this.views=new Map();
        for(const row of m.active.slice(0,8)){
            if(!Array.isArray(row))continue;
            const [by,p,base,radius,mix,rr,w,h,angle,spin,spell]=row;
            if(typeof by!=='string'||!vector(p)||!vector(base)||![radius,mix,rr,w,h,angle,spin].every(Number.isFinite))continue;
            const to=new Vector3(...p);
            this.views.set(by,{by,spell:spell===H.NAME?H.NAME:name,to,center:before.get(by)?.center||to.clone(),body:new Vector3(...base),radius,mix,rr,w,h,angle,spin});
        }
        this.left.clear();
        for(const row of m.left.slice(0,H.LEFT_MAX))if(Array.isArray(row)&&Number.isSafeInteger(row[0])&&vector(row[1])&&Number.isFinite(row[2])){
            this.left.set(row[0],{id:row[0],center:new Vector3(...row[1]),radius:row[2]});
        }
    }

    receive(m,net) {
        const {spells:S,api}=this;
        if(net.isHost){
            const peer=api.remotes().get(m.from),run=this.runs.get(m.from);
            if(!peer?.target||peer.dead||!Number.isSafeInteger(m.id))return;
            if(m.mode==='stop'&&run?.id===m.id){this.finish(run,'stop');return;}
            if(!vector(m.p)||!unit(m.d)||!vector(m.hand)||!Number.isFinite(m.stretch)||
                m.spread!==null&&!Number.isFinite(m.spread))return;
            const aim={p:new Vector3(...m.p),d:new Vector3(...m.d),relative:new Vector3(...m.hand),
                stretch:clamp(m.stretch,0,1),spread:m.spread===null?null:clamp(m.spread,0,3)};
            if(aim.p.distanceToSquared(peer.P.pos)>16||aim.relative.lengthSq()>16)return;
            if(m.mode==='start'&&!run){
                if(this.runs.size<8&&(m.spell===name||m.spell===H.NAME))this.start(m.from,m.id,aim,1,m.spell);
                else this.reply(m.from,{mode:'reject',id:m.id});
            }
            if(m.mode==='aim'&&run?.id===m.id)Object.assign(run,{aim,heard:this.clock});
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='view')this.see(m);
        if(m.mode==='steam'&&vector(m.p))this.steam(new Vector3(...m.p));
        if(m.mode==='accepted'&&this.pending?.id===m.id){this.local={id:m.id,k:this.pending.k,spell:this.pending.spell};this.pending=null;}
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
        if(m.mode==='ended'&&this.local?.id===m.id){
            const spell=this.local.spell===H.NAME?'Hellfire':'Fire Vortex';
            this.local=null;
            if(m.why==='water')api.hud(`Вода погасила ${spell}`);
        }
        if(m.mode==='award'&&(m.spell===name||m.spell===H.NAME))S._succeeded(m.spell);
        if(m.mode==='dark'&&m.dark===HELL.DARK)addDark(S.dark,m.dark,'kill');
        if(m.mode==='fallen'&&Number.isSafeInteger(m.tree)&&m.tree>=0&&vector(m.p))api.fell(m.tree,m.p[0],m.p[2],.25);
        if(m.mode==='hurt'&&(m.spell===name||m.spell===H.NAME)&&vector(m.d)&&Number.isFinite(m.hp)&&m.hp>0&&m.hp<=H.CREATURE_DMG&&
           Number.isFinite(m.push)&&m.push>=0&&m.push<=H.SURGE_PUSH)this.hurt(m.spell,m.hp,new Vector3(...m.d),m.by,m.inside===true,m.push);
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
    }

    disconnect() {
        if(this.pending)this.refund();
        this.local=null;
        this.views.clear();
        this.left.clear();
        this.hellHits.clear();
    }
}
