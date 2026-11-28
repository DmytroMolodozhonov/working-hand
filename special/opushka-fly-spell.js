import { FLIGHT, FlightController } from '../src/game/Flight.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { TAKEOFF_LOST } from '../src/game/PoseHint.js';

export class OpushkaFlySpell {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.flight=new FlightController();
    }

    handsUp() {
        const pose=this.api.pose?.();
        if(pose?.leftWrist&&pose.rightWrist&&pose.leftShoulder&&pose.rightShoulder){
            const raised=(wrist,shoulder)=>wrist.y<shoulder.y-.12;
            return raised(pose.leftWrist,pose.leftShoulder)&&raised(pose.rightWrist,pose.rightShoulder);
        }
        const left=this.spells.waterGrip('L')?.relative,right=this.spells.waterGrip('R')?.relative;
        return !!left&&!!right&&left.y>1.58&&right.y>1.58;
    }

    cast() {
        const S=this.spells,P=this.api.player();
        if(this.flight.resume()){this.api.hud('Флайн · полёт продолжен');return;}
        if(this.flight.active)return;
        if(this.api.rig()?.limp||P.locked||P.swimming){
            this.api.hud('Для взлёта освободитесь и встаньте на твёрдую поверхность');return;
        }
        const cost=S.noHarm?0:SPELL_COST.Flight;
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        this.tracked=!S.noHarm&&!!this.api.armsLive();
        if(this.tracked&&!this.handsUp()){
            this.api.hud('Поднимите обе руки над головой и произнесите «Флайн»');return;
        }
        S.mana-=cost;
        this.deposit=cost;
        this.flight.start();
        P.flying=true;
        P.grounded=false;
        S.sound('gust',P.pos,.65);
    }

    pause() {
        if(!this.flight.pause()){
            this.api.hud('Паузин работает только во время полёта');
            return;
        }
        this.api.hud('Паузин · произнесите «Флайн», чтобы продолжить полёт');
    }

    step(dt,P,altitude) {
        const S=this.spells,F=this.flight;
        if(!F.busy){P.magicTilt=0;return null;}
        const out=F.update(dt,{
            armsUp:!this.tracked||this.api.armsLive()&&this.handsUp(),
            torso:this.api.pose?.()?.torso??null,
            headPitch:P.pitch,
        });
        P.magicTilt=out.tilt;
        if(F.lastEvent==='cancelled'){
            F.lastEvent='cancelled-told';
            S.mana=Math.min(S.maxMana,S.mana+this.deposit);
            this.deposit=0;
            P.fallTop=null;
            P.vy=Math.min(0,P.vy);
            this.api.hud(TAKEOFF_LOST);
        }
        if(!F.active)return null;
        if(F.state==='cruise'&&this.deposit!==null){
            this.deposit=null;
            S._succeeded('Flight');
        }
        if(!S.noHarm){
            const drain=(F.hovering?FLIGHT.HOVER_COST:FLIGHT.COST)*dt;
            S.mana=Math.max(0,S.mana-drain);
            if(S.mana===0){F.land('tired');this.api.hud('Мана кончилась. Вы падаете');return null;}
        }
        if(F.touchGround(altitude/.52)){
            this.api.hud('Приземление');
            return null;
        }
        if(dt>0)out.up=Math.min(out.up,Math.max(0,(FLIGHT.CEILING-P.pos.y)/dt));
        return out;
    }
}
