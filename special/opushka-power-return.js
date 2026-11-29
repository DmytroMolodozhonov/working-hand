import { Ray, Vector3 } from 'three';
import { LEGACY } from '../src/game/Legacy.js';
import { MANA } from '../src/game/Mana.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const COST=SPELL_COST.GiveMyPower;
const FLOW_TIME=2.6;
const up=new Vector3(0,1,0);
const voice='Give Me My Power';

export class OpushkaPowerReturn {
    constructor(spells) {
        this.spells=spells;
        this.api=spells.api;
        this.ray=new Ray();
        this.flows=[];
        this.pending=null;
    }

    aim() {
        const {spells,api}=this;
        if(!api.armsLive())return spells.aim(false);
        const hand=api.wandHand?.()||'R';
        for(const side of [hand,hand==='R'?'L':'R']){
            if(!api.armRaised?.(side))continue;
            const grip=spells.waterGrip(side);
            if(grip)return {o:grip.p,d:grip.d};
        }
        return null;
    }

    target({o,d}) {
        const ray=this.ray.set(o,d),mine=this.spells._myId(),closest=new Vector3();
        let best=null,score=Infinity;
        for(const bone of this.spells.pilbidrio.bones.values()){
            if(bone.owner!==mine||!bone.legacy||bone.spent)continue;
            const center=new Vector3(...bone.p).addScaledVector(up,.24);
            const length=new Vector3(Math.sin(bone.yaw),0,Math.cos(bone.yaw)).multiplyScalar(.93);
            const dist=ray.distanceSqToSegment(center.clone().sub(length),center.clone().add(length),null,closest);
            const to=closest.clone().sub(o),range=to.length();
            if(range>LEGACY.RANGE)continue;
            const angle=range<1.5?0:d.angleTo(to);
            if(angle>LEGACY.CONE&&(dist>LEGACY.AIM_RADIUS**2||d.dot(to)<=0))continue;
            const rank=angle*5+range*.05;
            if(rank<score){best=bone;score=rank;}
        }
        return best;
    }

    cast() {
        const {spells,api}=this;
        if(this.pending)return false;
        const aim=this.aim();
        if(!aim){api.hud('Поднимите руку и направьте её на свои останки');return false;}
        const bone=this.target(aim);
        if(!bone){api.hud('Направьте руку на скелет, в котором осталась ваша сила');return false;}
        if(bone.seal){api.hud('Над телом провели ритуал. Вернуть прежнюю силу невозможно');return false;}
        const cost=spells.noHarm?0:COST;
        if(spells.mana<cost){api.hud('Не хватает маны');return false;}
        spells.mana-=cost;
        const net=api.net();
        if(net?.isClient){
            this.pending={id:bone.id,cost};
            net.send({t:'oppower',mode:'ask',id:bone.id});
            return true;
        }
        this.consume(bone,spells._myId());
        net?.send({t:'oppower',mode:'take',by:spells._myId(),id:bone.id});
        return true;
    }

    consume(bone,by) {
        if(!bone||bone.spent)return;
        bone.spent=true;
        bone.hasPower=false;
        const {api,spells}=this,legacy=bone.legacy;
        bone.legacy=null;
        const center=new Vector3(...bone.p).addScaledVector(up,.35);
        this.flows.push({by,center,age:0,spark:0});
        if(this.flows.length>4)this.flows.shift();
        spells.flash(center,0xffdd91,1.6,.26);
        if(!legacy||by!==spells._myId())return;
        spells.maxMana=Math.max(MANA.BASE,legacy.maxMana||MANA.BASE);
        spells.mana=Math.min(spells.maxMana,spells.mana+spells.maxMana-MANA.BASE);
        spells.successes=new Set(legacy.firstSpells||[]);
        spells.dark.restore(legacy.dark);
        if(legacy.learned)api.restoreLearning?.(legacy.learned);
        spells.recordDarkCast('GiveMyPower');
        spells._succeeded('GiveMyPower');
        spells.sound('cast',center,.9);
        api.hud('Прежняя сила вернулась');
    }

    message(m,net) {
        if(typeof m.id!=='string')return;
        const bone=this.spells.pilbidrio.bones.get(m.id);
        if(net.isHost&&m.mode==='ask'){
            const peer=this.api.remotes().get(m.from);
            if(!bone||bone.owner!==m.from||!bone.hasPower||bone.spent||bone.seal||!peer?.target||peer.dead||
                peer.P.pos.distanceToSquared(new Vector3(...bone.p))>(LEGACY.RANGE+2)**2){
                net.sendTo(m.from,{t:'oppower',mode:'reject',from:'H',id:m.id});
                return;
            }
            this.consume(bone,m.from);
            net.send({t:'oppower',mode:'take',by:m.from,id:m.id});
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending?.id===m.id){this.reject();return;}
        if(m.mode==='take'&&bone?.owner===m.by){
            if(this.pending?.id===m.id)this.pending=null;
            this.consume(bone,m.by);
        }
    }

    reject() {
        if(!this.pending)return;
        this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+this.pending.cost);
        this.pending=null;
        this.api.hud('Прежняя сила недоступна');
    }

    update(dt) {
        const {spells}=this;
        this.flows=this.flows.filter(flow=>{
            const toward=spells._bodyOf(flow.by);
            if((flow.age+=dt)>=FLOW_TIME||!toward)return false;
            flow.spark+=dt*74;
            const velocity=new Vector3(0,.1,0);
            while(flow.spark>=1){
                flow.spark--;
                const progress=Math.min(1,flow.age/FLOW_TIME*1.25);
                const phase=flow.age*18+flow.spark;
                const at=flow.center.clone().lerp(toward,progress);
                at.x+=Math.sin(phase)*(.3+(1-progress)*.67);
                at.y+=Math.sin(progress*Math.PI)*1.4+.5;
                at.z+=Math.cos(phase)*(.3+(1-progress)*.67);
                spells.glow.spawn(at,velocity,0xffde93,.034,.48,{grav:0,drag:1.5});
            }
            return true;
        });
    }
}
