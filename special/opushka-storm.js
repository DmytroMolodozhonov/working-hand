import { Vector3 } from 'three';
import { aimedAtSky, GATHER_SECONDS, RAIN_SECONDS, Storm, WEATHER } from '../src/fx/Storm.js';
import { RainSummon } from '../src/fx/RainSummon.js';
import { SunBeam } from '../src/fx/SunBeam.js';
import { RAIN } from '../src/game/RainDouse.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const at=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaStorm {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.nextWeather=WEATHER.CHECK;
        this.douse=0;
        this.requests=new Map();
        this.summoned=new Map();
        const api=this.api,weather=this;
        const world={cave:0,indoor:0,groundY:api.groundH,sky:{setWindow:(dir,k,span)=>api.stormWindow?.(dir,k,span)},
            setStorm:k=>api.stormTint?.(k)};
        const game={
            scene:api.scene,
            get camera(){return api.camera;},
            world,
            character:{group:{get position(){return api.player().pos;}}},
            handPose:(by,side)=>{
                if(by===spells._myId()){
                    const grip=spells.waterGrip(side);
                    return grip ? {origin:grip.p,dir:grip.d} : null;
                }
                const remote=api.remotes().get(by),palm=remote?.rig?.fingers?.[side]?.hb?.palm;
                return palm ? {origin:palm.getWorldPosition(new Vector3()),dir:new Vector3(0,1,0)} : null;
            },
            fx:{
                get shake(){return spells.shake;},
                set shake(value){spells.shake=value;},
                lightFlash:(point,color,strength,time)=>spells.flash(point,color,strength,time),
                spark:(point,color,size,velocity,life)=>spells.glow.spawn(point,velocity,color,size*.3,life,{grav:1.4}),
            },
            sound:{
                playThunder:volume=>spells.sound('boomMax',api.player().pos.clone().add(new Vector3(9,32,9)),volume??.5),
                playMagic:()=>spells.sound('cast',api.player().pos,.5),
                setRain:volume=>weather.rainSound(volume),
            },
        };
        this.world=world;
        this.storm=new Storm(game);
        game.storm=this.storm;
        this.summon=new RainSummon(game);
        this.sun=new SunBeam(game);
    }

    get thunder(){return this.storm.thunder;}

    raisedGrip(allowArm=false) {
        const S=this.spells,primary=this.api.wandHand?.()||'R';
        return [primary,primary==='R'?'L':'R']
            .filter(side=>this.api.armRaised(side)!==false)
            .map(side=>({side,grip:S.waterGrip(side)}))
            .find(hand=>aimedAtSky(hand.grip?.d,.5)||allowArm&&hand.grip?.relative?.y>1.55);
    }

    cast() {
        const S=this.spells,net=this.api.net(),P=this.api.player(),cost=S.noHarm?0:SPELL_COST.LetItRain;
        if(this.pending)return;
        if(!this.api.skyOpen(P.pos.clone().add(new Vector3(0,1.48,0)))){
            this.api.hud('Для грозы нужно открытое небо');return;
        }
        const hand=this.raisedGrip();
        if(!hand){this.api.hud('Направьте руку или палочку вверх');return;}
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        S.mana-=cost;
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost};
            net.send({t:'opstorm',mode:'ask',id,at:hand.grip.p.toArray(),side:hand.side});return;
        }
        this.start(hand.grip.p,RAIN_SECONDS,S._myId(),hand.side);
        net?.send({t:'opstorm',mode:'summon',id,by:S._myId(),at:hand.grip.p.toArray(),side:hand.side,left:RAIN_SECONDS});
        S._succeeded('LetItRain');
        this.api.hud('Гроза началась');
    }

    start(point,left,by,side) {
        this.storm.startRain(left);
        if(point)this.summon.cast(point,by,side);
    }

    get canClear() {
        return this.storm.k>.2||this.storm.thunder||this.storm.until>performance.now();
    }

    castSun() {
        const S=this.spells,net=this.api.net(),P=this.api.player(),cost=S.noHarm?0:SPELL_COST.ToTheSun;
        if(this.pending)return;
        if(!this.canClear){this.api.hud('To the Sun рассеивает облака во время дождя или грозы');return;}
        if(!this.api.skyOpen(P.pos.clone().add(new Vector3(0,1.48,0)))){
            this.api.hud('Для солнечного луча нужно открытое небо');return;
        }
        const hand=this.raisedGrip(true);
        if(!hand){this.api.hud('Направьте руку или палочку вверх');return;}
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        const id=++S._seq,point=hand.grip.p,by=S._myId();
        S.mana-=cost;
        if(net?.isClient){
            this.pending={id,cost};
            net.send({t:'opstorm',mode:'ask-sun',id,at:point.toArray(),side:hand.side});return;
        }
        this.sun.cast(point,by,hand.side);
        net?.send({t:'opstorm',mode:'clear',id,by,at:point.toArray(),side:hand.side});
        S._succeeded('ToTheSun');
        this.api.hud('Тучи расходятся');
    }

    message(m,net) {
        const S=this.spells;
        const sun=m.mode==='ask-sun',side=m.side==='L'||m.side==='R'?m.side:undefined;
        if(net.isHost&&(m.mode==='ask'||sun)&&m.from&&Number.isSafeInteger(m.id)&&at(m.at)){
            const previous=this.requests.get(m.from);
            if(previous?.id===m.id){net.sendTo(m.from,previous);return;}
            const body=S._bodyOf(m.from),point=new Vector3(...m.at);
            const okay=body&&body.distanceToSquared(point)<3.5**2&&this.api.skyOpen(body.clone().add(new Vector3(0,1.48,0)))&&(!sun||this.canClear);
            const reply=okay?{t:'opstorm',mode:sun?'clear':'summon',from:'H',id:m.id,by:m.from,at:m.at,side,left:RAIN_SECONDS}:
                {t:'opstorm',mode:'reject',from:'H',id:m.id};
            this.requests.set(m.from,reply);
            if(okay){
                if(sun)this.sun.cast(point,m.from,side);
                else this.start(point,RAIN_SECONDS,m.from,side);
                net.send(reply);
            }
            else net.sendTo(m.from,reply);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending&&this.pending.id===m.id){this.refund();return;}
        if(m.mode==='clear'&&at(m.at)&&this.firstNotice(m)){
            this.sun.cast(new Vector3(...m.at),m.by,side);
            if(m.by===S._myId()&&this.pending?.id===m.id){
                this.pending=null;
                S._succeeded('ToTheSun');
                this.api.hud('Тучи расходятся');
            }
            return;
        }
        if(!Number.isFinite(m.left)||m.left<=0||m.left>WEATHER.MIN+WEATHER.SPAN)return;
        if(m.mode==='natural'&&Number.isFinite(m.gather)&&m.gather>=0&&m.gather<=GATHER_SECONDS){
            this.storm.gatherThenRain(m.left,m.gather);
        }else if(m.mode==='summon'||m.mode==='sync'){
            const fresh=m.mode==='summon'&&at(m.at);
            if(fresh&&!this.firstNotice(m))return;
            this.start(fresh?new Vector3(...m.at):null,m.left,m.by,side);
            if(m.by===S._myId()&&this.pending?.id===m.id){
                this.pending=null;
                S._succeeded('LetItRain');
                this.api.hud('Гроза началась');
            }
        }
    }

    firstNotice(m) {
        const key=m.by+':'+m.id,now=performance.now();
        if(this.summoned.has(key))return false;
        this.summoned.set(key,now);
        for(const [previous,time] of this.summoned)if(now-time>180000)this.summoned.delete(previous);
        return true;
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Заклинание погоды не сработало. Мана возвращена');
    }

    sync(id,net) {
        const left=this.storm.rainLeft();
        if(left>0)net.sendTo(id,{t:'opstorm',mode:'sync',from:'H',left});
        const now=performance.now(),gather=Math.max(0,(this.storm.gatherTo-now)/1000);
        const natural=(this.storm.until-now)/1000-gather;
        if(natural>0)net.sendTo(id,{t:'opstorm',mode:'natural',from:'H',left:natural,gather});
    }

    rainSound(volume) {
        const ctx=this.api.audio();
        if(!ctx||ctx.state!=='running')return;
        if(volume<=0&&this.audio){
            const {source,gain,filter}=this.audio;
            this.audio=null;
            gain.gain.setTargetAtTime(0,ctx.currentTime,.07);
            source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
            source.stop(ctx.currentTime+.28);
            return;
        }
        if(!this.audio&&volume>.01){
            const buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),samples=buffer.getChannelData(0);
            let smoothed=0;
            for(let i=0;i<samples.length;i++){
                smoothed=(smoothed+.21*(Math.random()*2-1))/1.11;
                samples[i]=smoothed*.55+(Math.random()*2-1)*.16;
            }
            const source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
            filter.type='lowpass';filter.frequency.value=3800;source.buffer=buffer;source.loop=true;gain.gain.value=0;
            source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);source.start();
            this.audio={source,gain,filter};
        }
        if(this.audio)this.audio.gain.gain.setTargetAtTime(volume*.095,ctx.currentTime,.15);
    }

    update(dt) {
        const S=this.spells,net=this.api.net(),P=this.api.player();
        if(this.pending&&!net?.isClient)this.refund();
        if(!net?.isClient&&(this.nextWeather-=dt)<=0){
            this.nextWeather=WEATHER.CHECK;
            if(!this.storm.active&&Math.random()<WEATHER.CHANCE){
                const left=WEATHER.MIN+Math.random()*WEATHER.SPAN;
                this.storm.gatherThenRain(left,GATHER_SECONDS);
                net?.send({t:'opstorm',mode:'natural',left,gather:GATHER_SECONDS});
            }
        }
        if(this.storm.active||this.storm.gathering){
            const eyes=P.pos.clone().add(new Vector3(0,1.54,0));
            const open=this.api.skyOpen(eyes);
            this.world.cave=!open&&eyes.y<this.api.groundH(eyes.x,eyes.z)?1:0;
            this.world.indoor=!open&&!this.world.cave ? .96 : 0;
        }
        this.storm.update(dt);
        if(this.summon.t>=0)this.summon.update(dt);
        if(this.sun.t>=0)this.sun.update(dt);
        if(!this.storm.raining||this.storm.k<RAIN.MIN_K||(this.douse-=dt)>0)return;
        this.douse=RAIN.EVERY;
        const peers=net?.isHost?[...this.api.remotes().values()].map(r=>r.P.pos):[];
        const players=[P.pos,...peers];
        S.extinguishWhere(point=>players.some(p=>Math.hypot(p.x-point.x,p.z-point.z)<RAIN.R)&&this.api.skyOpen(point));
    }
}
