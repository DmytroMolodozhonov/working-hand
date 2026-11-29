import { Vector3 } from 'three';
import { WaterStorm, STORM, enoughWater, waterInReach } from '../src/game/WaterStorm.js';
import { BLOCK } from '../src/world/Terrain.js';
import { pushOf } from '../src/game/WaterVortex.js';
import { elementK } from '../src/game/HeroElement.js';

const name=STORM.NAME,sideKey=side=>side==='left'?'L':'R';
const bodyHeight=1.95, vertical=new Vector3(0,1,0);
const stateArray=s=>Array.isArray(s)&&s.length===18&&s.every(Number.isFinite);

export class OpushkaWaterStorm extends WaterStorm {
    constructor(spells) {
        const S=spells,api=S.api;
        const p=new Vector3(),group={get position(){return p.copy(api.player().pos).addScaledVector(vertical,bodyHeight);}};
        const game={
            get scene(){return api.scene;},get camera(){return api.camera;},
            get localId(){return S._myId();},get authority(){return !api.net()?.isClient;},
            get isDeadLocal(){return !!S.me.dead;},
            get config(){return {mode:S.noHarm?'creative':'free'};},
            get magicHand(){return api.wandHand?.()==='L'?'left':'right';},
            character:{group,
                getHandWorldPosition:(side,out=new Vector3())=>out.copy(S.waterGrip(sideKey(side))?.p||group.position),
                getPointingDirection:(side,out=new Vector3())=>out.copy(S.waterGrip(sideKey(side))?.d||S.aim(false).d),
                isArmRaised:side=>api.armRaised(sideKey(side))!==false,
                handLost:side=>!!api.rig()?.cuts?.['arm'+sideKey(side)],
            },
            items:{heldOf:kind=>kind==='wand'&&api.wandHeld?.()?{side:game.magicHand}:null},
            combat:{
                get enabled(){return !S.noHarm;},get fatigue(){return S.mana;},set fatigue(value){S.mana=value;},
                get maxFatigue(){return S.maxMana;},get dead(){return !!S.me.dead;},
                get frozen(){return S.me.frozen>0;},get stunned(){return S.me.stun>0;},
                check:spell=>!S.noHarm&&S.mana<STORM.COST*elementK(api.element(),spell)?'Не хватает маны':null,
                pay:spell=>{if(!S.noHarm)S.mana-=STORM.COST*elementK(api.element(),spell);},
                drain:amount=>{
                    if(S.noHarm)return true;
                    S.mana=Math.max(0,S.mana-amount*elementK(api.element(),name));
                    return S.mana>0;
                },
                manaOut:()=>!S.noHarm&&S.mana<=0,
                center:out=>out.copy(api.player().pos).addScaledVector(vertical,.95),
                damage:(hp,by)=>S._damage(hp,by,name),
                shieldFactor:from=>S._shieldHit(from,api.player().pos.clone().addScaledVector(vertical,1),null,true,false,sh=>sh.by===S._myId())?1:0,
            },
            mana:{success:spell=>S._succeeded(spell)},
            fx:{get shake(){return S.shake;},set shake(value){S.shake=value;}},
            sound:{playWaterRise:()=>S.sound('splash',api.player().pos,.64),playSplash:()=>S.sound('splash',api.player().pos,.56)},
            hud:{setVoice:message=>api.hud(message.replace(/<\/?b>/g,''))},
            collision:{groundY:(x,z)=>api.groundH(x,z)},
            _flameBlock:(x,y,z)=>api.solid(x,y,z)>.02?'solid':null,
            vortex:{_pointedWater:side=>{
                const grip=S.waterGrip(sideKey(side));
                return grip&&S.waterVortex.source(grip.p,grip.d,S._myId());
            },_push:(flow,kind,id)=>game.storm.push(flow,kind,id)},
            fire:{douse:(p,r)=>S.extinguishWhere(q=>q.distanceToSquared(p)<r*r,STORM.TICK)?1:0},
            duel:{_bodies:()=>game.storm.bodies(),_creature:(kind,id)=>game.storm.subject(kind,id)},
            castleLife:{hit:(npc,hp,_dir,by)=>api.village()?.hit(npc,hp,new Vector3(),by,{hostile:true})},
            animals:{hit:(pg,hp)=>{pg.hp=(pg.hp??20)-hp;if(pg.hp<=0){pg.dead=true;pg.ko=1e9;pg.state='ko';pg.deadAt=performance.now();}}},
            terrain:{data:{get:(x,y,z)=>game.storm.getWater(x,y,z),set:(x,y,z,block)=>game.storm.setWater(x,y,z,block)}},
            sync:{waterStorm:(state,why)=>game.storm.sendState(state,why)},
        };
        super(game);
        game.storm=this;
        this.spells=S;
        this.api=api;
        this.columns=new Map();
        this.dirty=new Map();
        this.sentBy=new Map();
        this.packetId=0;
        this.paid=0;
    }

    cast(isFinal) {
        const S=this.spells,before=S.mana,result=super.cast(isFinal);
        if(result){
            this.packetId=++S._seq;
            this.paid=before-S.mana;
            S.noteInvisibleAction(this.me);
        }
        return result;
    }

    _stretch(side) {
        const g=this.spells.waterGrip(sideKey(side));
        return g?.relative?Math.max(0,Math.min(1,(Math.hypot(g.relative.x,g.relative.z)-.18)/.57)):.55;
    }

    _spread() {
        const left=this.spells.waterGrip('L'),right=this.spells.waterGrip('R');
        return left&&right?left.p.distanceTo(right.p):null;
    }

    bodies() {
        return this.spells._targets().filter(t=>t.npc||t.pg).map(t=>({kind:t.npc?'v':'a',id:t.npc?t.id:t.i,
            a:t.base||t.c,b:t.c,r:t.r}));
    }

    subject(kind,id) {
        if(kind==='v')return this.api.village()?.people.find(n=>n.id===id);
        if(kind==='a')return this.api.pigs[id];
        return null;
    }

    push(flow,kind,id) {
        const S=this.spells,{dir,by}=flow,force=pushOf(flow.volume,flow.power);
        if(kind==='p'&&id===this.me){S.waterVortex.pushMe(dir,force,by);return;}
        const target=this.subject(kind,id);
        if(!target||target.dead)return;
        if(kind==='v')this.api.village().hit(target,0,dir,by,{push:force.speed*.7,up:force.knock?6:3.5,stun:force.knock?2.5:.8,hostile:true});
        else{
            target.vel.addScaledVector(dir,force.speed).setY(force.knock?6:3.5);
            target.state='ko';target.ko=Math.max(target.ko??0,force.knock?2.5:.8);
        }
    }

    getWater(x,y,z) {
        const dy=this.api.groundH(x,z);
        if(y<=dy)return BLOCK.STONE;
        if(y>0||!this.api.rawWaterAt(x,z)||this.spells.waterPart?.dryAt(x,z))return BLOCK.AIR;
        return this.columns.get(x+':'+z)?.levels.has(y)?BLOCK.AIR:BLOCK.WATER;
    }

    setWater(x,y,z,block) {
        const key=x+':'+z;
        let column=this.columns.get(key);
        if(!column){column={levels:new Set(),depth:0};this.columns.set(key,column);}
        if(block===BLOCK.AIR)column.levels.add(y);
        else column.levels.delete(y);
        let depth=0;
        while(column.levels.has(-depth))depth++;
        column.depth=depth;
        this.dirty.set(key,[x,z,depth]);
        if(!column.levels.size)this.columns.delete(key);
    }

    drainedAt(x,z) {return this.columns.get(Math.round(x)+':'+Math.round(z))?.depth??0;}

    update(dt) {
        if(!this.state&&!this.remote.size&&!this.floods.length&&!this.refills.length&&!this.spray?.mesh?.visible){
            this._t+=dt;
            return false;
        }
        super.update(dt);
        if(!this.state&&!this.remote.size&&!this.refills.length&&this.columns.size)this.clearColumns();
        for(const by of this.sentBy.keys())if(by!==this.me&&!this.remote.has(by))this.sentBy.delete(by);
        if(this.dirty.size){this.api.waterDrainTexture?.(this.dirty.values(),this.columns.size>0);this.dirty.clear();}
        return !!this.state;
    }

    sendState(s,why) {
        const net=this.api.net();
        if(!net)return;
        const packet={t:'opwaterstorm',mode:'state',by:this.me,id:this.packetId,s,why};
        if(net.isHost){
            if(s)this.sentBy.set(this.me,packet);
            else this.sentBy.delete(this.me);
        }
        net.send(packet);
    }

    receive(m,net) {
        if(net.isHost){
            const by=m.from,peer=this.api.remotes().get(by);
            if(!peer?.target||!Number.isSafeInteger(m.id))return;
            const previous=this.sentBy.get(by),s=m.s;
            if(s===null){
                if(previous?.id!==m.id)return;
                this.sentBy.delete(by);
                this.onNet({by,s:null});
                net.send({t:'opwaterstorm',mode:'state',by,id:m.id,s:null});
                return;
            }
            if(!stateArray(s)||peer.dead||s[3]<0||s[3]>STORM.R_MAX+.1||s[4]<0||s[4]>1||s[17]<0||s[17]>STORM.MAX_VOLUME||
                s.slice(14,17).some(value=>value!==Math.trunc(value)))return;
            const body=new Vector3(peer.target.x,peer.target.y+bodyHeight,peer.target.z),at=new Vector3(...s.slice(0,3));
            if(body.distanceToSquared(at)>42**2||body.distanceToSquared(new Vector3(...s.slice(11,14)))>6**2)return;
            if(previous?.id===m.id&&s.slice(14,17).some((value,i)=>value!==previous.s[i+14]))return;
            if(previous?.id!==m.id){
                if(previous)return;
                const src=new Vector3(s[14],s[15]-1.5,s[16]);
                if(body.distanceToSquared(src)>22**2||!enoughWater(waterInReach(this.game.terrain.data,src).count)){
                    net.sendTo(by,{t:'opwaterstorm',mode:'reject',from:'H',id:m.id});return;
                }
            }
            const packet={t:'opwaterstorm',mode:'state',by,id:m.id,s};
            this.sentBy.set(by,packet);
            this.onNet(packet);
            net.send(packet);
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.state&&m.id===this.packetId){
            const f=this.state;
            this.state=null;
            this._sent=false;
            this.refills.push({list:f.list,n:f.drawn,at:this._t});
            this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+this.paid);
            this.paid=0;
            this.api.hud('Водяная буря не началась. Мана возвращена');
            return;
        }
        if(m.mode!=='state'||typeof m.by!=='string'||m.s!==null&&!stateArray(m.s))return;
        if(m.by===this.me){if(m.id===this.packetId)this.paid=0;return;}
        this.onNet(m);
    }

    sync(id,net) {
        for(const m of this.sentBy.values())net.sendTo(id,{...m,from:'H'});
    }

    removePeer(id) {
        this.sentBy.delete(id);
        this.onNet({by:id,s:null});
    }

    clearColumns() {
        for(const key of this.columns.keys()){
            const [x,z]=key.split(':').map(Number);
            this.dirty.set(key,[x,z,0]);
        }
        this.columns.clear();
    }

    disconnect() {
        this.clearColumns();
        if(this.dirty.size)this.api.waterDrainTexture?.(this.dirty.values(),false);
        this.dirty.clear();
        this.sentBy.clear();this.remote.clear();
        this.state=null;this._sent=false;this.floods.length=this.refills.length=0;
        super.update(.001);
    }
}
