import { Vector3 } from 'three';
import { ALL_ROUND, BREAKS_GODS, isDivine, isMagicKind, payDivine, PGODS } from '../src/game/ProtectionGods.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const raisedSides=['L','R'];
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaGodsShield {
    constructor(spells,catalog) {
        this.spells=spells;
        this.api=spells.api;
        this.catalog=catalog;
    }

    get mine() {
        return this.spells.shields.find(sh=>sh.gods&&!sh.dead&&sh.by===this.spells._myId());
    }

    cast(name) {
        const S=this.spells, api=this.api, by=S._myId(), cost=SPELL_COST[name], dome=this.catalog[name].sphere;
        if(this.mine?.name===name)return;
        if(this.mine?.sphere&&!dome){api.hud('На вас уже божественный купол');return;}
        if(S.electrum?.mine||S.helios?.on||S.sunRay?.busy||S.whirl?.mine||S.levitating||S.drawdown?.mine||S.invisible){
            api.hud('Сначала завершите действующее заклинание командой «Стоп»');
            return;
        }
        const current=S.shields.find(sh=>sh.by===by&&!sh.dead);
        const pose=api.armsLive();
        if(dome&&pose){
            const left=S.waterGrip('L')?.relative,right=S.waterGrip('R')?.relative;
            const shoulder=api.player().crouch?1.02:1.30;
            const arm=h=>Math.abs(h.y-shoulder)<.26&&Math.abs(h.z)<.35;
            if(!left||!right||left.x*right.x>=0||Math.abs(left.x-right.x)<1.15||!arm(left)||!arm(right)){
                api.hud('Разведите руки в стороны, как буква Т');
                return;
            }
        }
        const primary=api.wandHand?.()||'R',free=primary==='R'?'L':'R';
        const primaryGrip=pose&&S.waterGrip(primary),freeGrip=pose&&S.waterGrip(free);
        const side=freeGrip&&(!primaryGrip||freeGrip.relative?.y>(primaryGrip.relative?.y??0)+.15)?free:primary;
        const hold=S.waterGrip(side)||S.aim(false);
        if(!hold?.d)return;
        const {d}=hold,o=hold.p||hold.o;
        if(!S.noHarm&&S.mana<cost){api.hud('Не хватает маны');return;}
        const credit=current&&!current.sphere&&current.t<3?(SPELL_COST[current.name]??0):0;
        if(!S.noHarm)S.mana=Math.min(S.maxMana,S.mana-cost+credit);
        S._shield(name,o,d,by,{side});
        S._succeeded(name);
        api.hud(dome?'Божественный купол · 5 маны в секунду · «Стоп», чтобы снять':
            'Божественный щит · 3 маны в секунду · «Стоп», чтобы снять');
        api.net()?.send({t:'opgodshield',mode:'begin',by,name,p:o.toArray(),d:d.toArray(),side});
    }

    message(m,net) {
        const by=net.isHost?m.from:m.by;
        if(!by||by===this.spells._myId()||net.isClient&&m.from!=='H')return;
        if(m.mode==='begin'&&this.catalog[m.name]?.gods&&vector(m.p)&&vector(m.d)&&raisedSides.includes(m.side)){
            const p=new Vector3(...m.p),d=new Vector3(...m.d),body=this.spells._bodyOf(by);
            if(net.isHost&&(!body||body.distanceToSquared(p)>4**2||Math.abs(d.lengthSq()-1)>.03))return;
            this.spells._shield(m.name,p,d,by,{side:m.side});
        }else if(m.mode==='off'){
            const shield=this.spells.shields.find(sh=>sh.by===by&&sh.gods&&!sh.dead);
            if(shield)this.remove(shield,!!m.broken,false);
        }else return;
        if(net.isHost)net.send({...m,by});
    }

    stop(broken=false) {
        const shield=this.mine;
        if(!shield)return false;
        this.remove(shield,broken,true);
        return true;
    }

    remove(shield,broken,announce) {
        shield.dead=true;
        if(broken){
            const S=this.spells;
            for(let i=0;i<40;i++){
                const angle=i*2.399963,velocity=new Vector3(Math.cos(angle)*2,Math.random()*3,Math.sin(angle)*2);
                S.glow.spawn(shield.pos,velocity,i%3?PGODS.GOLD:PGODS.GOLD_LIGHT,.04,.6,{grav:3,drag:2});
            }
            S.flash(shield.pos,PGODS.GOLD,3,.3);
            S.sound('crack',shield.pos,.75);
        }
        if(announce)this.api.net()?.send({t:'opgodshield',mode:'off',by:shield.by,broken});
    }

    update(dt) {
        const S=this.spells,shield=this.mine;
        for(const active of S.shields){
            if(active.gods&&active.t>2&&active.by!==S._myId()&&!this.api.remotes().has(active.by))active.dead=true;
        }
        if(!shield)return;
        if(S.me.dead||this.api.rig()?.limp&&!shield.sphere){this.stop();return;}
        if(this.api.armsLive()&&!shield.sphere){
            const relative=S.waterGrip(shield.side)?.relative;
            if(relative){
                const earlier=shield.hand;
                shield.hand=relative.clone();
                if(earlier&&shield.t>.25&&relative.distanceTo(earlier)>Math.max(.28,dt*8)){
                    this.stop();return;
                }
            }
        }
        if(S.noHarm)return;
        const drain=(shield.sphere?PGODS.DRAIN_MAX:PGODS.DRAIN)*dt;
        if(S.mana<drain){
            S.mana=0;
            this.stop();
            this.api.hud('Мана кончилась — божественная защита погасла');
        }else S.mana-=drain;
    }

    hit(kind,direction=null,share=1,front=false) {
        const S=this.spells,shield=this.mine;
        if(!shield)return 1;
        const facing=front||direction&&direction.dot(shield.dir)<-.04;
        if(!shield.sphere&&!facing&&!ALL_ROUND.has(kind))return 1;
        if(BREAKS_GODS.has(kind)){this.stop(true);return 0;}
        if(!isMagicKind(kind)||!isDivine(kind)||S.noHarm)return 0;
        const result=payDivine(S.mana,SPELL_COST[kind],share);
        S.mana=result.mana;
        if(result.pass<=0)return 0;
        this.stop(true);
        return share>0?result.pass/share:0;
    }
}
