import { Vector3 } from 'three';
import { aimedAtSky, GATHER_SECONDS, RAIN_SECONDS, Storm, WEATHER } from '../src/fx/Storm.js';
import { RainSummon } from '../src/fx/RainSummon.js';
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
        const world={cave:0,indoor:0,groundY:api.groundH,
            setStorm:k=>api.stormTint?.(k)};
        const game={
            scene:api.scene,
            get camera(){return api.camera;},
            world,
            character:{group:{get position(){return api.player().pos;}}},
            fx:{
                get shake(){return spells.shake;},
                set shake(value){spells.shake=value;},
                lightFlash:(point,color,strength,time)=>spells.flash(point,color,strength,time),
                spark:(point,color,size,velocity,life)=>spells.glow.spawn(point,velocity,color,size*.3,life,{grav:1.4}),
            },
            sound:{
                playThunder:volume=>spells.sound('boomMax',api.player().pos.clone().add(new Vector3(9,32,9)),volume??.5),
                setRain:volume=>weather.rainSound(volume),
            },
        };
        this.world=world;
        this.storm=new Storm(game);
        this.summon=new RainSummon(game);
    }

    get thunder(){return this.storm.thunder;}

    cast() {
        const S=this.spells,net=this.api.net(),P=this.api.player(),cost=S.noHarm?0:SPELL_COST.LetItRain;
        if(this.pending)return;
        if(!this.api.skyOpen(P.pos.clone().add(new Vector3(0,1.48,0)))){
            this.api.hud('Для грозы нужно открытое небо');return;
        }
        const primary=this.api.wandHand?.()||'R';
        const hand=[primary,primary==='R'?'L':'R']
            .filter(side=>this.api.armRaised(side)!==false)
            .map(side=>S.waterGrip(side))
            .find(grip=>aimedAtSky(grip?.d,.5));
        if(!hand){this.api.hud('Направьте руку или палочку вверх');return;}
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        S.mana-=cost;
        const id=++S._seq;
        if(net?.isClient){
            this.pending={id,cost};
            net.send({t:'opstorm',mode:'ask',id,at:hand.p.toArray()});return;
        }
        this.start(hand.p,RAIN_SECONDS);
        net?.send({t:'opstorm',mode:'summon',id,by:S._myId(),at:hand.p.toArray(),left:RAIN_SECONDS});
        S._succeeded('LetItRain');
        this.api.hud('Гроза началась');
    }

    start(point,left) {
        this.storm.startRain(left);
        if(point)this.summon.cast(point);
    }

    message(m,net) {
        const S=this.spells;
        if(net.isHost&&m.mode==='ask'&&m.from&&Number.isSafeInteger(m.id)&&at(m.at)){
            const previous=this.requests.get(m.from);
            if(previous?.id===m.id){net.sendTo(m.from,previous);return;}
            const body=S._bodyOf(m.from),point=new Vector3(...m.at);
            const okay=body&&body.distanceToSquared(point)<3.5**2&&this.api.skyOpen(body.clone().add(new Vector3(0,1.48,0)));
            const reply=okay?{t:'opstorm',mode:'summon',from:'H',id:m.id,by:m.from,at:m.at,left:RAIN_SECONDS}:
                {t:'opstorm',mode:'reject',from:'H',id:m.id};
            this.requests.set(m.from,reply);
            if(okay){this.start(point,RAIN_SECONDS);net.send(reply);}
            else net.sendTo(m.from,reply);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending&&this.pending.id===m.id){this.refund();return;}
        if(!Number.isFinite(m.left)||m.left<=0||m.left>WEATHER.MIN+WEATHER.SPAN)return;
        if(m.mode==='natural'&&Number.isFinite(m.gather)&&m.gather>=0&&m.gather<=GATHER_SECONDS){
            this.storm.gatherThenRain(m.left,m.gather);
        }else if(m.mode==='summon'||m.mode==='sync'){
            const fresh=m.mode==='summon'&&at(m.at);
            const key=m.by+':'+m.id;
            const now=performance.now();
            if(fresh&&this.summoned.has(key))return;
            if(fresh){
                this.summoned.set(key,now);
                for(const [previous,time] of this.summoned)if(now-time>180000)this.summoned.delete(previous);
            }
            this.start(fresh?new Vector3(...m.at):null,m.left);
            if(m.by===S._myId()&&this.pending?.id===m.id){
                this.pending=null;
                S._succeeded('LetItRain');
                this.api.hud('Гроза началась');
            }
        }
    }

    refund() {
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Не удалось вызвать грозу');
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
        if(!this.storm.raining||this.storm.k<RAIN.MIN_K||(this.douse-=dt)>0)return;
        this.douse=RAIN.EVERY;
        const peers=net?.isHost?[...this.api.remotes().values()].map(r=>r.P.pos):[];
        const players=[P.pos,...peers];
        S.extinguishWhere(point=>players.some(p=>Math.hypot(p.x-point.x,p.z-point.z)<RAIN.R)&&this.api.skyOpen(point));
    }
}
