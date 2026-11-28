import { Vector3 } from 'three';
import { BLOCK } from '../src/world/Terrain.js';
import { BUILD_SPELLS } from '../src/game/Builder.js';
import { FLASK, GlassBlowing, flasksFromSlots } from '../src/game/GlassBlowing.js';

const CAST_GAP=.9, HINT='Нужно 5 песка или 1 осколок стекла на колбу';
const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

export class OpushkaFlasks {
    constructor(spells){
        this.spells=spells;
        this.api=spells.api;
        this.clock=0;
        this.lastCast=-Infinity;
        this.pending=null;
        this.lastRequest=new Map();
        this.seen=new Map();
        this.animation=new GlassBlowing({
            scene:this.api.scene,
            inventory:{storeItem:item=>!spells.me.dead&&this.api.inventory().storeItem(item)},
            items:{auth:true,spawnLoose:(item,at,{vel})=>this.api.inventory().dropLoose(item,at,vel)},
            hud:{setVoice:text=>this.api.hud(spells.me.dead?'Колбы упали рядом':text)},
            fx:{spark:(p,color,size,vel,life)=>spells.glow.spawn(p,vel,color,size,life,{drag:1.4})},
            sound:{spellCast:(_name,at)=>spells.sound('fxCreate',at,.55)},
        });
    }

    cast(o,d,hand){
        const S=this.spells,cost=S.noHarm?0:BUILD_SPELLS.CreateFlask.cost;
        if(this.pending||this.clock-this.lastCast<CAST_GAP)return;
        if(this.api.armRaised?.(hand)===false){this.api.hud('Поднимите руку и скажите «Create a Flask»');return;}
        if(S.mana<cost){this.api.hud('Не хватает маны');return;}
        const inventory=this.api.inventory();
        const hit=S._worldHit(o,o.clone().addScaledVector(d,FLASK.REACH),0);
        const target=hit?.kind==='ground'?hit.p:null;
        const pile=target?inventory.loose.filter(entry=>!entry.onTake&&entry.item.kind==='glass'&&
            entry.model.position.distanceToSquared(target)<=FLASK.PILE_R**2):[];
        const at=o.clone().addScaledVector(d,1.6).add(new Vector3(0,.3,0));
        if(pile.length){
            let n=0;
            const from=[];
            for(const entry of pile){
                const count=entry.item.count||1,take=Math.min(count,FLASK.MAX-n);
                if(!take)break;
                from.push(entry.model.position.toArray());
                if(count===take)inventory.discardLoose(entry);
                else entry.item.count=count-take;
                n+=take;
            }
            this.complete(this.payload(at,n,'pile',from),cost);
            return;
        }
        if(this.api.flaskSand(o,d,false)){
            const net=this.api.net();
            if(net?.isClient){
                const id=++S._seq;
                S.mana-=cost;
                this.pending={id,cost};
                net.send({t:'opflask-ask',id,o:o.toArray(),d:d.toArray()});
                return;
            }
            const recipe=this.api.flaskSand(o,d,true);
            if(recipe?.n){this.complete(this.payload(at,recipe.n,'sand',recipe.from),cost);return;}
            if(!S.noHarm){this.api.hud('На этом участке нужно не меньше 5 песка');return;}
        }
        const used=flasksFromSlots(inventory.slots);
        if(!used.n&&!S.noHarm){this.api.hud(HINT);return;}
        for(const item of [...inventory.slots]){
            if(item?.kind==='glass'&&used.glass){
                item.count??=1;
                const count=Math.min(used.glass,item.count);
                inventory.take(item,count);used.glass-=count;
            }else if(item?.kind==='res'&&item.block===BLOCK.SAND&&used.sand){
                const count=Math.min(used.sand,item.count);
                inventory.take(item,count);used.sand-=count;
            }
        }
        this.complete(this.payload(at,used.n||1,used.n?'slots':'none'),cost);
    }

    payload(at,n,src,f=[],by=this.spells._myId(),id=++this.spells._seq){
        return {t:'opflask-show',id,by,x:at.x,y:at.y,z:at.z,n,src,f};
    }

    complete(message,cost,share=true){
        this.lastCast=this.clock;
        this.spells.mana-=cost;
        this.spells.noteInvisibleAction(this.spells._myId());
        this.spells._succeeded('CreateFlask');
        this.animation.start(message,true);
        if(share)this.api.net()?.send(message,true);
        this.api.hud('Колба выдувается из расплавленной капли');
    }

    requested(m,by){
        const net=this.api.net(),body=this.spells._bodyOf(by);
        if(!net?.isHost||!by||!Number.isSafeInteger(m.id))return;
        let recipe=null,at=null;
        const previous=this.lastRequest.get(by);
        if(previous?.id===m.id){
            net.sendTo(by,previous.response);
            return;
        }
        if(this.clock-(previous?.time??-Infinity)>=CAST_GAP&&vector(m.o)&&vector(m.d)&&body){
            const o=new Vector3(...m.o),d=new Vector3(...m.d);
            if(o.distanceToSquared(body)<4**2&&Math.abs(d.lengthSq()-1)<.025){
                recipe=this.api.flaskSand(o,d,true);
                at=o.addScaledVector(d,1.6).add(new Vector3(0,.3,0));
            }
        }
        const cast=recipe?.n?this.payload(at,recipe.n,'sand',recipe.from,by,m.id):null;
        const response={t:'opflask-grant',from:'H',id:m.id,cast};
        this.lastRequest.set(by,{id:m.id,time:this.clock,response});
        net.sendTo(by,response);
        if(cast){this.receive(cast,by);net.send(cast);}
    }

    grant(m){
        if(this.pending?.id!==m.id)return;
        const {cost}=this.pending;
        this.pending=null;
        if(!m.cast){this.refund(cost);this.api.hud('На этом участке не хватило песка');return;}
        this.complete(m.cast,0,false);
    }

    receive(m,by){
        if(!by||by===this.spells._myId()||!Number.isSafeInteger(m.id)||
            !Number.isInteger(m.n)||m.n<1||m.n>FLASK.MAX||![m.x,m.y,m.z].every(Number.isFinite)||
            !Array.isArray(m.f)||m.f.length>12||!m.f.every(vector))return;
        const position=this.spells._bodyOf(by),at=new Vector3(m.x,m.y,m.z);
        if(!position||position.distanceToSquared(at)>8**2)return;
        const key=by+':'+m.id;
        if(this.seen.has(key))return;
        this.seen.set(key,this.clock);
        this.animation.start({...m,id:key});
    }

    refund(cost){
        const S=this.spells;
        S.mana=Math.min(S.maxMana,S.mana+cost);
    }

    update(dt){
        this.clock+=dt;
        if(this.pending&&!this.api.net()?.isClient){this.refund(this.pending.cost);this.pending=null;}
        for(const [key,time] of this.seen)if(this.clock-time>15)this.seen.delete(key);
        for(const [by,state] of this.lastRequest)if(this.clock-state.time>15)this.lastRequest.delete(by);
        this.animation.update(dt);
    }

    snapshot(){
        return this.animation.list.filter(effect=>effect.mine).map(({id,at,n,sand})=>({
            id,x:at.x,y:at.y,z:at.z,n,src:sand?'sand':'pile',f:[],
        }));
    }

    restore(effects){
        if(!Array.isArray(effects))return;
        for(const effect of effects){
            if(!effect||!Number.isInteger(effect.n)||effect.n<1||effect.n>FLASK.MAX||![effect.x,effect.y,effect.z].every(Number.isFinite))continue;
            this.animation.start({...effect,id:++this.spells._seq,f:[]},true);
        }
    }
}
