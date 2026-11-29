import { Vector3 } from 'three';
import { HELIOS, Helios } from '../src/game/Helios.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { aimedAtSky } from '../src/fx/Storm.js';

const handKey = side => side==='left'?'L':'R';
const originalSide = side => side==='L'?'left':'right';
const point = value => Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export class OpushkaHelios extends Helios {
    constructor(spells) {
        const api=spells.api;
        const side=()=>originalSide(api.wandHand?.()||'R');
        const raised=hand=>!api.armsLive()||api.armRaised?.(handKey(hand));
        const aim=hand=>api.armsLive()?spells.waterGrip(handKey(hand)):spells.aim(false);
        super({
            scene:api.scene,
            get camera(){return api.camera;},
            get localId(){return spells._myId();},
            get isDeadLocal(){return !!spells.me.dead;},
            remotes:{get:by=>{
                const peer=api.remotes().get(by);
                return peer&&!peer.dead?{position:peer.P.pos}:null;
            }},
            character:{
                group:{get position(){return api.player().pos;}},
                isArmRaised:raised,
                getHandWorldPosition:(hand,out)=>{
                    const at=aim(hand);
                    return out.copy(at?.p||at?.o||api.player().pos);
                },
                getHandDirection:(hand,out)=>out.copy(aim(hand)?.d||new Vector3()),
            },
            wandSide:()=>api.wandHeld?.()!==false&&!spells.me.wandOut?side():null,
            magicHand:side(),
            hud:{setVoice:text=>api.hud(text.replace(/<[^>]+>/g,''))},
            combat:{
                get enabled(){return !spells.noHarm;},
                get fatigue(){return spells.mana;},
                check:()=>!spells.noHarm&&spells.mana<SPELL_COST.Helios?'Не хватает маны':null,
                pay:()=>{if(!spells.noHarm)spells.mana-=SPELL_COST.Helios;},
                drain:cost=>{
                    if(spells.noHarm)return true;
                    if(spells.mana<cost){spells.mana=0;return false;}
                    spells.mana-=cost;
                    return true;
                },
            },
            mana:{success:()=>spells._succeeded('Helios')},
            fx:{
                get shake(){return spells.shake;},
                set shake(value){spells.shake=value;},
                spark:(p,c,sz,v,life)=>spells.glow.spawn(p,v,c,sz*.35,life,{grav:0}),
                lightFlash:(at,color,k,t)=>spells.flash(at,color,k*.4,t),
            },
            sound:{
                playThunder:volume=>spells.sound('boomMax',api.player().pos,volume),
                playSpellFx:(_key,point,volume)=>spells.sound('gust',point??api.player().pos,volume),
            },
        });
        this.api=api;
        this.spells=spells;
        this.game.spells={cast:(_name,_o,d,hand,by)=>this.fire(api.player().pos.clone().add(new Vector3(0,1.9,0)),d,by,hand)};
        this.game.sync={
            spell:(_name,_o,_d,hand)=>{
                const dir=aim(hand)?.d;
                api.net()?.send({t:'ophelios',mode:'begin',by:spells._myId(),side:hand,p:api.player().pos.toArray(),d:dir?.toArray()});
            },
            stopSpells:()=>api.net()?.send({t:'ophelios',mode:'stop',by:spells._myId()}),
        };
        this.light={k:0,dir:new Vector3()};
    }

    cast(isFinal){
        if(this.api.skyOpen?.(this.api.player().pos.clone().add(new Vector3(0,1.35,0)))===false){
            this.api.hud('Для Helios нужно открытое небо');
            return null;
        }
        return super.cast(isFinal);
    }

    message(m,net){
        if(net.isClient&&m.from==='H'&&m.mode==='state'){
            if(!Array.isArray(m.suns)||m.suns.length>10)return;
            const now=performance.now();
            for(const sun of m.suns){
                if(typeof sun?.by!=='string'||sun.by===this.spells._myId()||this.suns.has(sun.by)||
                    !point(sun.p)||!Number.isFinite(sun.age)||sun.age<0||sun.age>HELIOS.MAX_T+HELIOS.FADE||
                    (sun.offAge!==null&&(!Number.isFinite(sun.offAge)||sun.offAge<0||sun.offAge>HELIOS.FADE)))continue;
                const [x,y,z]=sun.p;
                this.suns.set(sun.by,{by:sun.by,mine:false,x,y,z,tx:x,tz:z,age:sun.age,offAge:sun.offAge,seen:now});
            }
            return;
        }
        const by=net.isHost?m.from:m.by;
        if(!by||by===this.spells._myId()||net.isClient&&m.from!=='H')return;
        if(m.mode==='stop'){
            this.stopBy(by);
        }else if(m.mode==='begin'&&point(m.p)&&point(m.d)&&['left','right'].includes(m.side)){
            const from=this.spells._bodyOf(by),p=new Vector3(...m.p),d=new Vector3(...m.d);
            if(net.isHost&&(!from||p.distanceToSquared(from)>4**2||!aimedAtSky(d,.5)||Math.abs(d.lengthSq()-1)>.03||
                this.api.skyOpen?.(p.clone().add(new Vector3(0,1.35,0)))===false||
                this.suns.has(by)&&this.suns.get(by).offAge==null))return;
            this.fire(p.add(new Vector3(0,1.9,0)),d,by,m.side);
        }else return;
        if(net.isHost)net.send({...m,by});
    }

    sync(id,net){
        const suns=[...this.suns.values()].map(s=>({by:s.by,p:[s.x,s.y,s.z],age:s.age,offAge:s.offAge}));
        if(suns.length)net.sendTo(id,{t:'ophelios',from:'H',mode:'state',suns});
    }

    update(dt){
        if(this.on&&(this.spells.me.stun>0||this.api.rig()?.limp))this.stop('hit');
        for(const [by,state] of this.suns){
            if(!state.mine&&this.api.remotes().get(by)?.dead)this.stopBy(by);
        }
        super.update(dt);
        const {x,y,z}=this.api.player().pos;
        this.api.heliosLight?.(this.lightAt(x,y,z,this.light));
    }
}
