import { BodyFinder } from '../src/game/BodyFinder.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { Vector3 } from 'three';

export class OpushkaReperio extends BodyFinder {
    constructor(spells) {
        const api=spells.api;
        const height=new Vector3(0,2,0),position=new Vector3();
        super({
            scene:api.scene,
            get localId(){return spells._myId();},
            get isDeadLocal(){return !!spells.me.dead;},
            get lastDeath(){return spells.lastDeath;},
            character:{group:{get position(){return position.copy(api.player().pos).add(height);}}},
            hud:{setVoice:message=>api.hud(message),seekPath:null},
            death:{bodies:{values:function*(){
                for(const bone of spells.pilbidrio.bones.values()){
                    const [x,y,z]=bone.p;
                    const time=bone.id.split(':').at(-2);
                    yield {id:'p'+bone.owner+'_'+time,k:'p',who:bone.owner,x,y,z};
                }
            }}},
            fx:{spark:(p,color,size,v,life)=>spells.glow.spawn(p,v,color,size*.45,life,{grav:0,drag:.8})},
        });
        this.spells=spells;
        this.api=api;
        this.floorCache=new Map();
    }

    cast() {
        const result=this.find();
        if(!result.ok){this.api.hud(result.why);return false;}
        const cost=SPELL_COST.Reperio,spells=this.spells;
        if(!spells.noHarm&&spells.mana<cost){this.api.hud('Не хватает маны');return false;}
        if(!spells.noHarm)spells.mana-=cost;
        this.start(result);
        spells._succeeded('Reperio');
        spells.recordDarkCast('Reperio');
        spells.sound('cast',this.api.player().pos,.55);
        return true;
    }

    _route() {
        this.floorCache.clear();
        super._route();
    }

    _ground(x,z,fromY,toY,u) {
        const estimate=fromY+(toY-fromY)*u;
        const key=x+':'+z+':'+Math.round(estimate*2);
        if(this.floorCache.has(key))return this.floorCache.get(key);
        const outdoor=this.api.groundH(x,z);
        const level=this.api.liftFloor?.(x,z,estimate+1.5)??outdoor;
        const submerged=outdoor<0&&level>=outdoor-.3&&this.api.waterAt(x,z);
        const ground=submerged?0:level;
        this.floorCache.set(key,ground);
        return ground;
    }
}
