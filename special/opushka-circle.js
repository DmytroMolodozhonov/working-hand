import { Vector3 } from 'three';
import { CIRCLE, CircleAttack, circleBlock, circleDamage, circleForm, circleFront, circleThrow } from '../src/game/CircleAttack.js';
import { SoundManager } from '../src/audio/SoundManager.js';

const point = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const keyOf = target => target.id ?? (target.kind === 'pig' ? 'pig:' + target.i : null);
const heightLimit = 25;

export class OpushkaCircle {
    constructor(spells, catalog) {
        this.spells = spells;
        const api = this.api = spells.api;
        this.catalog = catalog;
        this.requests = new Map();
        this.seen = new Map();
        const p = new Vector3(), v = new Vector3();
        this.visual = new CircleAttack({
            scene: api.scene,
            get localId() { return spells._myId(); },
            character: { group: { get position() { return api.player().pos; } } },
            world: { terrain: { data: { topLayer: (x,z) => api.groundH(x,z)+.5 } } },
            sound: { playCrack: at => spells.sound('thud',at,.25) },
            fx: {
                get shake() { return spells.shake; },
                set shake(k) { spells.shake=k; },
                lightFlash: (at,color,k,t) => spells.flash(at,color,k*.5,t),
                smoke: { spawn: (x,y,z,a,b,c,color,size,life) => spells.smoke.spawn(p.set(x,y,z),v.set(a,b,c),color,size*.4,life,{grow:.5,alpha:.48}) },
                debris: { spawn: (x,y,z,a,b,c,color,size,life) => spells.clods.throwClod(p.set(x,y,z),v.set(a,b,c),color,size*.5,life) },
                glow: { spawn: (x,y,z,a,b,c,color,size,life) => spells.glow.spawn(p.set(x,y,z),v.set(a,b,c),color,size*.16,life,{grav:2}) },
            },
            mana: { success: name => spells._succeeded(name) },
        });
    }

    cast(name) {
        const S=this.spells, net=this.api.net(), player=this.api.player(), me=S._myId();
        if(this.pending||this.visual.busy)return;
        const form=circleForm(name===CIRCLE.MAXIMA.NAME);
        const why=circleBlock({enabled:!S.noHarm,max:S.maxMana,mana:S.mana},form);
        if(why){this.api.hud(why==='max'?'Нужно ячеек маны: '+form.minMax:'Не хватает маны');return;}
        if(this.api.armsLive()){
            const l=S.waterGrip('L')?.relative,r=S.waterGrip('R')?.relative;
            const shoulder=player.crouch?1.02:1.30;
            const level=h=>Math.abs(h.y-shoulder)<.26&&Math.abs(h.z)<.35;
            if(!l||!r||l.x*r.x>=0||Math.abs(l.x-r.x)<1.15||!level(l)||!level(r)){
                this.api.hud('Разведите руки в стороны, как буква Т');return;
            }
        }
        const cost=S.noHarm?0:form.name===CIRCLE.NAME?CIRCLE.COST:CIRCLE.MAXIMA.COST;
        const data={id:++S._seq,name,by:me,p:player.pos.toArray()};
        S.mana-=cost;
        if(net?.isClient){
            this.pending={id:data.id,cost};
            net.send({t:'opcircle',mode:'ask',data});
        }else this.accept(data,net);
    }

    valid(data) {
        return Number.isSafeInteger(data?.id)&&this.catalog[data.name]?.kind==='circle'&&point(data.p);
    }

    message(m,net) {
        const {data}=m, S=this.spells;
        if(net.isHost&&m.mode==='ask'&&m.from&&this.valid(data)){
            const previous=this.requests.get(m.from);
            if(previous?.id===data.id){net.sendTo(m.from,previous.reply);return;}
            const from=S._bodyOf(m.from);
            if(!from||from.distanceToSquared(new Vector3(...data.p))>3.5**2||this.visual.list.some(w=>w.by===m.from)){
                const reply={t:'opcircle',from:'H',mode:'reject',id:data.id};
                this.requests.set(m.from,{id:data.id,reply,at:performance.now()});
                net.sendTo(m.from,reply);return;
            }
            this.accept({...data,by:m.from,p:from.toArray()},net);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='start'&&this.valid(data)&&typeof data.by==='string')this.start(data);
        if(m.mode==='reject'&&this.pending&&m.id===this.pending.id)this.refund();
        if(m.mode==='ground'&&Array.isArray(m.edits)&&point(m.p)&&Number.isSafeInteger(m.id)&&
            Number.isFinite(m.inner)&&Number.isFinite(m.outer)&&m.inner>=3&&m.outer>m.inner&&
            m.outer-m.inner<=CIRCLE.BAND&&[CIRCLE.RADIUS,CIRCLE.MAXIMA.RADIUS].includes(m.range)&&m.outer<=m.range){
            const key='ground:'+m.by+':'+m.id+':'+m.inner;
            if(this.seen.has(key))return;
            this.seen.set(key,performance.now());
            const center=new Vector3(...m.p);
            this.api.village?.()?.ruinRing(center,m.inner,m.outer,m.range,m.by);
            this.api.applySubsidence(m.edits,center,m.outer,m.by,true);
        }
        if(m.mode==='hit'&&m.who===S._myId()&&this.catalog[m.name]?.kind==='circle'&&point(m.dir)&&
            Number.isSafeInteger(m.id)&&Number.isFinite(m.hp)&&m.hp>=0&&m.hp<=45&&
            Number.isFinite(m.push)&&m.push>=0&&m.push<=45&&Number.isFinite(m.up)&&m.up>=0&&m.up<=24){
            const key='hit:'+m.by+':'+m.id+':'+m.ray;
            if(this.seen.has(key))return;
            this.seen.set(key,performance.now());
            if(m.ray||m.push===0)S._damage(m.hp,m.by,m.name);
            else S.hurtMe(m.name,new Vector3(...m.dir),m.by,{hp:m.hp,push:m.push,up:m.up,stun:3});
        }
    }

    accept(data,net) {
        const S=this.spells, form=circleForm(data.name===CIRCLE.MAXIMA.NAME), p=new Vector3(...data.p);
        const targets=S._targets().filter(t=>{
            const id=keyOf(t)??S._myId(),d=Math.hypot(t.c.x-p.x,t.c.z-p.z);
            return id!==data.by&&d>=form.island&&d<=form.R&&Math.abs(t.c.y-p.y)<heightLimit;
        });
        for(let i=targets.length-1;i>0;i--){
            const other=Math.floor(Math.random()*(i+1));
            [targets[i],targets[other]]=[targets[other],targets[i]];
        }
        const count=form.rays[0]+Math.floor(Math.random()*(form.rays[1]-form.rays[0]+1));
        data.rays=targets.slice(0,count).map((target,index)=>({
            who:keyOf(target)??S._myId(),to:target.c.toArray(),at:.3+1.2*index/Math.max(1,count-1)+Math.random()*.15,
        }));
        this.start(data);
        const reply={t:'opcircle',from:'H',mode:'start',data};
        this.requests.set(data.by,{id:data.id,reply,at:performance.now()});
        net?.send(reply);
    }

    start(data) {
        const S=this.spells, key=data.by+':'+data.id;
        if(this.seen.has(key))return;
        this.seen.set(key,performance.now());
        const p=new Vector3(...data.p), max=data.name===CIRCLE.MAXIMA.NAME, f=circleForm(max);
        const rays=Array.isArray(data.rays)?data.rays.slice(0,8).filter(r=>
            r&&typeof r.who==='string'&&point(r.to)&&Number.isFinite(r.at)&&r.at>=0&&r.at<3):[];
        const mine=data.by===S._myId();
        const wave={p,c:p.clone(),f,max,mine,by:data.by,id:data.id,t:0,front:0,band:f.island,
            hit:new Set(),props:new Set(),rays:rays.map(r=>({...r,done:false})),flash:[]};
        this.visual._build(wave);
        this.visual.list.push(wave);
        this.playChoir(p,max);
        if(mine){
            if(this.pending?.id===data.id)this.pending=null;
            this.api.hud('Волна расходится. Вы защищены на островке');
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Круговая волна не началась. Мана возвращена');
    }

    prepareChoir() {
        const context=this.api.audio?.();
        if(!context||context.state!=='running'||this.choir)return;
        this.choirMaker??=SoundManager.prototype._synthCircleAttackGen.call({context});
        const part=this.choirMaker.next();
        if(part.done){this.choir=part.value;this.choirMaker=null;}
    }

    playChoir(at,max) {
        const S=this.spells, context=this.api.audio?.();
        S.sound('boomMax',at,.65);
        if(!this.choir||!context||context.state!=='running')return;
        const source=context.createBufferSource(),gain=context.createGain();
        source.buffer=this.choir;
        source.playbackRate.value=max ? .94 : 1;
        gain.gain.value=.65*Math.max(.05,1-at.distanceTo(this.api.player().pos)/90);
        source.connect(gain);
        gain.connect(context.destination);
        source.onended=()=>{source.disconnect();gain.disconnect();};
        source.start();
    }

    update(dt) {
        const S=this.spells, net=this.api.net(), now=performance.now();
        if(this.pending&&!net?.isClient)this.refund();
        this.prepareChoir();
        for(const [key,at] of this.seen)if(now-at>18000)this.seen.delete(key);
        for(const [by,req] of this.requests)if(now-req.at>18000)this.requests.delete(by);
        for(const wave of [...this.visual.list]){
            wave.t+=dt;
            wave.front=circleFront(wave.t,wave.f.R);
            const pos=S._bodyOf(wave.by);
            if(pos)wave.c.copy(pos);
            wave.look.grp.position.copy(wave.c);
            this.advanceGround(wave,net);
            if(!net?.isClient)this.hit(wave,net);
            this.updateRays(wave,net,dt);
            this.visual._look(wave,dt);
            if(wave.t>CIRCLE.TIME+.8){
                this.visual._end(wave);
            }
        }
    }

    advanceGround(w,net) {
        const limit=Math.min(w.f.R,w.band+CIRCLE.BAND);
        if(w.band>=limit||w.front+1e-5<limit)return;
        if(!net?.isClient){
            this.api.village?.()?.ruinRing(w.p,w.band,limit,w.f.R,w.by);
            const edits=this.api.circleTerrain(w.p,w.band,limit,w.f.R,w.by);
            net?.send({t:'opcircle',mode:'ground',id:w.id,by:w.by,p:w.p.toArray(),inner:w.band,outer:limit,range:w.f.R,edits});
        }
        w.band=limit;
    }

    hit(w,net) {
        const S=this.spells, me=S._myId();
        for(const target of S._targets()){
            const who=keyOf(target)??me, d=Math.hypot(target.c.x-w.c.x,target.c.z-w.c.z);
            const player=target.kind==='me'||target.kind==='friend';
            if(who===w.by||w.hit.has(who)||d>w.front||Math.abs(target.c.y-w.c.y)>heightLimit||
                (player&&d<w.f.island&&w.front<w.f.island))continue;
            w.hit.add(who);
            if(player&&d<w.f.island)continue;
            this.impact(w,target,who,d,circleDamage(d,w.f),false,net);
        }
        this.api.blowItems?.((point,entry)=>{
            const push=point.clone().sub(w.c).setY(0),distance=push.length();
            if(distance<w.f.island||distance>w.front||w.props.has(entry))return null;
            w.props.add(entry);
            return push.normalize().multiplyScalar(6).setY(5);
        });
    }

    impact(w,target,who,d,damage,ray,net) {
        const S=this.spells;
        const dir=target.c.clone().sub(w.c).setY(0).normalize();
        if(dir.lengthSq()<.1)dir.set(1,0,0);
        const flying=target.kind==='me'?this.api.player().flying:target.flying;
        const push=ray||flying?{speed:0,toss:0}:circleThrow(d,w.f);
        const shield=S.shields.find(s=>s.by===who&&!s.dead);
        const hp=Math.round(damage*(shield?(shield.sphere ? .25 : .5):1));
        if(target.kind==='me'){
            if(ray||flying)S._damage(hp,w.by,w.f.name);
            else S.hurtMe(w.f.name,dir,w.by,{hp,push:push.speed,up:push.toss,stun:3});
        }else if(target.kind==='friend'){
            net?.sendTo(who,{t:'opcircle',mode:'hit',from:'H',id:w.id,name:w.f.name,who,by:w.by,
                hp,push:push.speed,up:push.toss,dir:dir.toArray(),ray});
        }else if(target.kind==='resident'){
            this.api.village().hit(target.npc,hp,dir,w.by,{push:push.speed,up:push.toss,stun:ray?0:3});
        }else if(target.kind==='pig'){
            const pig=target.pg;
            pig.hp=(pig.hp??20)-hp;
            if(!ray){pig.vel.addScaledVector(dir,push.speed).setY(push.toss);pig.ko=2.4;pig.state='ko';}
            if(pig.hp<=0){pig.dead=true;pig.ko=1e9;pig.deadAt=performance.now();}
        }
    }

    updateRays(w,net,dt) {
        const S=this.spells;
        let targets;
        for(const ray of w.rays){
            if(ray.done||w.t<ray.at)continue;
            ray.done=true;
            targets??=S._targets();
            const target=targets.find(t=>(keyOf(t)??S._myId())===ray.who);
            const from=w.c.clone().add(new Vector3(0,1.5,0));
            const to=target?.c||new Vector3(...ray.to);
            const mesh=S._makeBeam(0xffd447,0xfff6d0);
            S._setBeam(mesh,from,to,.071);
            w.flash.push({mesh,left:.44});
            S.flash(to,0xffdfa0,1.3,.22);
            if(target&&!net?.isClient)this.impact(w,target,ray.who,0,w.f.rayDmg,true,net);
        }
        w.flash=w.flash.filter(arc=>{
            arc.left-=dt;
            if(arc.left>0)return true;
            arc.mesh.removeFromParent();
            arc.mesh.material.dispose();
            return false;
        });
    }
}
