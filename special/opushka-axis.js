import { Vector3 } from 'three';
import { TimeTurn, TURN, earthIsDay, earthTurn, easeTurn, solveTurn } from '../src/game/TimeTurn.js';
import { sunAt } from '../src/world/World.js';
import { aimedAtSky } from '../src/fx/Storm.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const UP=new Vector3(0,1,0);
const COST=SPELL_COST.Axis;
const phaseOK=value=>Number.isFinite(value)&&value>=0&&value<1;
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const wrapPhase=phase=>((phase%1)+1)%1;

/** Match the selected lighting preset to the rising or setting side of the original sun path. */
export function axisPresetPhase(elevation,setting) {
    const direction=new Vector3();
    const height=Math.sin(elevation*Math.PI/180);
    const start=setting ? .25 : 0;
    const turn=solveTurn(phase=>{
        const y=sunAt(start+phase,direction);
        return TURN.DAY+(setting?height-y:y-height);
    },false);
    return turn===null?start:wrapPhase(start+turn);
}

export function axisSun(phase,start,presetDirection,out) {
    sunAt(start,out);
    const yaw=Math.atan2(presetDirection.x,presetDirection.z)-Math.atan2(out.x,out.z);
    sunAt(phase,out);
    return out.applyAxisAngle(UP,yaw);
}

export class OpushkaAxis extends TimeTurn {
    constructor(spells) {
        const api=spells.api;
        super({
            scene:api.scene,
            get localId(){return spells._myId();},
            character:{group:{get position(){return api.player().pos;}}},
            hud:{setVoice:message=>api.hud(message)},
            mana:{success:()=>spells._succeeded('Axis')},
            dayPhase:()=>api.axisPhase(),
            fx:{
                get shake(){return spells.shake;},
                set shake(value){spells.shake=value;},
                spark:(p,color,size,v,life)=>spells.glow.spawn(p,v,color,size*.35,life,{grav:0}),
                lightFlash:(p,color,k,t)=>spells.flash(p,color,k*.4,t),
            },
            sound:{playSpellFx:(key,p)=>spells.sound(key,p,1,null,{ref:140})},
        });
        this.spells=spells;
        this.api=api;
        this.pending=null;
    }

    cast() {
        const {api,spells}=this,hand=api.wandHand?.()||'R';
        if(this.turning||this.pending)return api.hud('Планета уже поворачивается');
        const aim=api.armsLive()?[hand,hand==='R'?'L':'R']
            .filter(side=>api.armRaised?.(side)).map(side=>spells.waterGrip(side))
            .find(grip=>grip&&aimedAtSky(grip.d,TURN.SKY_AIM)):spells.aim(false);
        if(!aimedAtSky(aim?.d,TURN.SKY_AIM))return api.hud('Поднимите руку или палочку к небу и скажите «Axis»');
        const net=api.net(),cost=spells.noHarm?0:COST;
        if(spells.mana<cost)return api.hud('Не хватает маны');
        const p=api.player().pos.clone();
        if(net?.isClient){
            this.pending={cost};
            spells.mana-=cost;
            net.send({t:'opaxis',mode:'ask',d:aim.d.toArray()});
            return true;
        }
        if(!this.begin(p,spells._myId(),net))return false;
        spells.mana-=cost;
        return true;
    }

    begin(p,by,net) {
        if(this.turning)return false;
        const phase=this.api.axisPhase(),toNight=earthIsDay(phase),fraction=earthTurn(phase,toNight);
        if(fraction==null)return false;
        const state={t:'opaxis',mode:'begin',p:p.toArray(),by,phase,fraction,toNight,age:0};
        this.receive(state);
        net?.send(state);
        return true;
    }

    receive({p,phase,fraction,toNight,by,age}) {
        this.anims.length=0;
        this.start(new Vector3(...p),new Vector3(fraction,toNight?1:-1,-1),by);
        const turn=this.anims[0];
        turn.phase=phase;
        turn.started=performance.now()-age*1000;
        this.api.setAxisPhase(wrapPhase(phase+easeTurn(age/TURN.DUR)*fraction));
        if(age===0&&by===this.spells._myId()){
            this.pending=null;
            this.game.hud.setVoice(toNight?'Axis! Солнце садится…':'Axis! Солнце поднимается…');
            this.spells.sound('fxAxis',new Vector3(...p));
        }
    }

    reject() {
        if(!this.pending)return;
        this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+this.pending.cost);
        this.pending=null;
        this.game.hud.setVoice('Axis не сработал');
    }

    message(m,net) {
        if(net.isHost&&m.mode==='ask'&&typeof m.from==='string'){
            const peer=this.api.remotes().get(m.from);
            const d=vector(m.d)?new Vector3(...m.d):null;
            if(!peer?.target||peer.dead||!d||Math.abs(d.lengthSq()-1)>.03||!aimedAtSky(d,TURN.SKY_AIM)||
                !this.begin(peer.P.pos,m.from,net))net.sendTo(m.from,{t:'opaxis',mode:'reject',from:'H'});
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject')this.reject();
        if(m.mode==='settled'&&phaseOK(m.phase))this.api.setAxisPhase(m.phase);
        if(m.mode==='begin'&&vector(m.p)&&phaseOK(m.phase)&&Number.isFinite(m.fraction)&&m.fraction>0&&m.fraction<=1&&
            typeof m.toNight==='boolean'&&typeof m.by==='string'&&Number.isFinite(m.age)&&m.age>=0&&m.age<TURN.DUR)this.receive(m);
    }

    sync(id,net) {
        const turn=this.anims[0];
        if(!turn||turn.t>=TURN.DUR){
            const phase=this.api.savedAxisPhase();
            if(phase!==null)net.sendTo(id,{t:'opaxis',mode:'settled',from:'H',phase});
            return;
        }
        net.sendTo(id,{t:'opaxis',mode:'begin',from:'H',by:turn.by,p:[turn.x,turn.y,turn.z],
            phase:turn.phase,fraction:turn.f,toNight:turn.toNight,age:turn.t});
    }

    update() {
        const turn=this.anims[0];
        if(turn)super.update(Math.max(0,(performance.now()-turn.started)/1000-turn.t));
    }

    _move(turn) {
        this.api.setAxisPhase(wrapPhase(turn.phase+turn.applied*turn.f));
    }

    _drawFor(turn,dt) {
        super._drawFor(turn,Math.min(dt,.05));
    }
}
