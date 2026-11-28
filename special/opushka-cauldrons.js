import { Color, Matrix4, Vector3 } from 'three';
import { BUILD_SPELLS } from '../src/game/Builder.js';
import { CauldronForge, FORGE, isForgeMetal } from '../src/game/CauldronForge.js';
import { makeCauldronModel } from '../src/game/CauldronModel.js';
import { CAULDRON, addIngredient, addWater, brewWindow, innerRadius, newBrew, spill, stepBrew, surfaceY, takePortion } from '../src/game/Potions.js';
import { disposeModel, isGodGift, newUid } from '../src/game/ItemTypes.js';
import { BrewBar, brewBarState } from '../src/game/BrewBar.js';
import { handContact, pushMove } from '../src/game/Cauldrons.js';

const SCALE=.55, R=CAULDRON.R_BODY*SCALE, HEIGHT=CAULDRON.H*SCALE, HANG=.35;
const COST=BUILD_SPELLS.CreateCauldron.cost;
const BREW_WINDOW=brewWindow();
const validVector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const armorKinds=['helmet','chest','legs'];
const metal=item=>isForgeMetal(item)&&!isGodGift(item)&&armorKinds.includes(item.piece);
const waterColor=new Color(0x3a6fa8), hotColor=new Color(0xa0e3d8), sludgeColor=new Color(0x515620);

export class OpushkaCauldrons {
    constructor(spells){
        this.spells=spells;
        this.api=spells.api;
        this.list=new Map();
        this.forging=new Map();
        this.pending=null;
        this.pendingUses=new Map();
        this.uses=new Map();
        this.priorHands={};
        this.bubbleMatrix=new Matrix4();
        this.lastCast=-Infinity;
        this.clock=0;
        this.forge=new CauldronForge({
            authority:true,
            scene:this.api.scene,
            character:{group:{get position(){return spells.api.player().pos;}}},
            cauldrons:{list:this.list,spawn:record=>this.finishForge(record)},
            fx:{spark:(p,c,s,v,t)=>spells.glow.spawn(p,v,c,s,t,{drag:1.3})},
            sound:{spellCast:(_name,at)=>spells.sound('fxCreate',at,.6)},
        });
    }

    cast(o,d,hand){
        const S=this.spells, I=this.api.inventory(), fee=S.noHarm?0:COST;
        if(this.pending||this.clock-this.lastCast<.9)return;
        if(this.api.armRaised?.(hand)===false){this.api.hud('Поднимите руку, чтобы отлить котёл');return;}
        if(S.mana<fee){this.api.hud('Не хватает маны');return;}
        if(this.list.size+this.forging.size>=FORGE.MAX){this.api.hud('Достигнут предел котлов в мире');return;}
        const hit=S._worldHit(o,o.clone().addScaledVector(d,FORGE.REACH),0);
        const center=hit?.p??o.clone().addScaledVector(d,5), player=this.api.player();
        const pile=I.loose.filter(e=>!e.onTake&&metal(e.item)&&e.model.position.distanceToSquared(center)<=FORGE.PILE_R**2).slice(0,FORGE.NEED);
        const slots=I.slots.filter(metal).slice(0,FORGE.NEED-pile.length);
        const consumed=[...pile.map(e=>({item:e.item,p:e.model.position.clone()})),...slots.map(item=>({item}))];
        if(consumed.length<FORGE.NEED&&!S.noHarm){this.api.hud('На котёл нужны три металлические детали доспехов');return;}
        const forward=new Vector3(d.x,0,d.z);
        if(forward.lengthSq()<1e-6)forward.set(-Math.sin(player.yaw),0,-Math.cos(player.yaw));
        const point=pile.length?center:player.pos.clone().addScaledVector(forward.normalize(),4.5);
        point.y=this.api.cauldronFloor(point.x,point.z,pile.length?point.y+1:player.pos.y+1);
        if(!this.placeable(point)){this.api.hud('Найдите свободное место для котла');return;}
        const k=consumed.map(e=>e.item.piece),m=consumed.map(e=>+!!e.item.magic),f=consumed.map(e=>e.p?.toArray()||null);
        while(k.length<FORGE.NEED){k.push(armorKinds[k.length]);m.push(0);f.push(null);}
        const id='forge:'+newUid(),data={id,x:point.x,y:point.y,z:point.z,yaw:player.yaw,k,m,f,by:S._myId()};
        for(const entry of pile)I.discardLoose(entry);
        for(const item of slots){item.count??=1;I.take(item,1);}
        S.mana-=fee;this.lastCast=this.clock;
        const net=this.api.net();
        if(net?.isClient){
            this.pending={id,fee,consumed};
            net.send({t:'opcauldron',mode:'forge',data});
        }else this.beginForge(data,true);
    }

    placeable(point){
        return Math.abs(point.x)<470&&Math.abs(point.z)<470&&Number.isFinite(point.y)&&
            !this.api.cauldronBlocked(point,R)&&![...this.list.values(),...this.forging.values()]
                .some(c=>Math.hypot(c.x-point.x,c.z-point.z)<2*R&&Math.abs(c.y-point.y)<HEIGHT);
    }

    validForge(data){
        return typeof data?.id==='string'&&data.id.startsWith('forge:')&&data.id.length<100&&
            [data.x,data.y,data.z,data.yaw].every(Number.isFinite)&&Array.isArray(data.k)&&data.k.length===3&&data.k.every(k=>armorKinds.includes(k))&&
            Array.isArray(data.f)&&data.f.length===3&&data.f.every(v=>v===null||validVector(v))&&Array.isArray(data.m)&&data.m.length===3;
    }

    beginForge(data,author,announce=true){
        if(this.forging.has(data.id)||this.list.has(data.id))return;
        this.forging.set(data.id,data);
        this.forge.start(data,author);
        if(announce&&data.by===this.spells._myId()){
            this.pending=null;
            this.spells._succeeded('CreateCauldron');
            this.api.hud('Доспехи плавятся. Котёл появится после остывания');
        }
        if(author)this.api.net()?.send({t:'opcauldron',mode:'started',data});
    }

    cancel(){
        if(!this.pending)return;
        const {fee,consumed}=this.pending,S=this.spells,I=this.api.inventory();
        S.mana=Math.min(S.maxMana,S.mana+fee);
        for(const {item,p} of consumed){
            const restored={...item,count:1};
            if(p||!I.storeItem(restored))I.placeLoose(p?item:restored,p||this.api.player().pos,.16);
        }
        this.pending=null;
        this.api.hud('Отливка не началась. Мана и доспехи возвращены');
    }

    finishForge(record){
        this.forging.delete(record.id);
        const pot=this.spawn(record);
        this.publish(pot);
        return pot;
    }

    spawn(record){
        let pot=this.list.get(record.id);
        if(!pot){
            const {group,liquid,bubbles}=makeCauldronModel();
            group.scale.setScalar(SCALE);
            pot={id:record.id,group,liquid,bubbles,st:newBrew(),t:0,sync:0};
            this.api.scene.add(group);
            this.list.set(record.id,pot);
        }
        const {x,y,z,yaw}=record;
        Object.assign(pot,{x,y,z,yaw,tilt:record.tilt||0,heating:!!record.heating});
        if(record.st)pot.st={...newBrew(),...record.st,ings:{...record.st.ings},seq:[...(record.st.seq||[])]};
        this.place(pot);
        return pot;
    }

    place(pot){
        pot.group.position.set(pot.x,pot.y+(pot.heating?HANG:0),pot.z);
        pot.group.rotation.set(pot.tilt,pot.yaw,0);
        pot.group.updateMatrixWorld(true);
    }

    record(pot){
        const {id,x,y,z,yaw,tilt,heating,st}=pot;
        return {id,x,y,z,yaw,tilt,heating,st};
    }

    publish(pot){
        if(!this.api.net()?.isClient)this.api.net()?.send({t:'opcauldron',mode:'state',data:this.record(pot)});
    }

    sync(id){
        const net=this.api.net();
        for(const data of this.forging.values())net?.sendTo(id,{t:'opcauldron',from:'H',mode:'started',data});
        for(const pot of this.list.values())net?.sendTo(id,{t:'opcauldron',from:'H',mode:'state',data:this.record(pot)});
    }

    snapshot(){return {list:[...this.list.values()].map(p=>this.record(p)),forging:[...this.forging.values()]};}

    restore(state){
        if(!state)return;
        for(const data of state.list||[])if(typeof data?.id==='string'&&[data.x,data.y,data.z,data.yaw].every(Number.isFinite))this.spawn(data);
        for(const data of state.forging||[])if(this.validForge(data))this.beginForge(data,true,false);
    }

    boxes(x0,x1,z0,z1){
        const boxes=[];
        for(const p of this.list.values())if(p.x+R>=x0&&p.x-R<=x1&&p.z+R>=z0&&p.z-R<=z1)boxes.push({
            minX:p.x-R,maxX:p.x+R,minZ:p.z-R,maxZ:p.z+R,minY:p.y,maxY:p.y+HEIGHT+(p.heating?HANG:0),pot:p,
        });
        return boxes;
    }

    opening(position,above=.8){
        for(const pot of this.list.values()){
            if(pot.tilt>.2)continue;
            const y=position.y-pot.group.position.y;
            if(Math.hypot(position.x-pot.x,position.z-pot.z)<=CAULDRON.R_IN*SCALE+.16&&y>=.15&&y<=HEIGHT+above)return pot;
        }
        return null;
    }

    catchWater(drop){
        if(drop.frozen||drop.vel.y>1)return false;
        const pot=this.opening(drop.pos,drop.radius);
        if(!pot||drop.pos.y+drop.radius<pot.group.position.y+HEIGHT-.16)return false;
        if(!this.api.net()?.isClient){
            addWater(pot.st,CAULDRON.FULL);
            this.publish(pot);
        }
        this.spells.waterBurst(drop.pos,.7,.75);
        return true;
    }

    deposit(item,position){
        const pot=this.opening(position);
        if(!pot)return false;
        const net=this.api.net();
        if(net?.isClient){
            const id=++this.spells._seq;
            this.pendingUses.set(id,{item,position:position.clone()});
            net.send({t:'opcauldron',mode:'ingredient',id,pot:pot.id,kind:item.kind});
        }else this.storeRemainder(item,position,pot,this.addIngredient(pot,item.kind));
        return true;
    }

    addIngredient(pot,kind){
        const result=addIngredient(pot.st,kind,1);
        if(result==='in'||result==='spoil')this.publish(pot);
        if(result==='cold'||result==='dry')this.api.hud(result==='cold'?'Дождитесь кипения воды':'Сначала наполните котёл водой');
        return result==='in'||result==='spoil';
    }

    storeRemainder(item,position,pot,used){
        const left=(item.count||1)-(used?1:0);
        if(!left)return;
        const p=pot?new Vector3(pot.x,pot.group.position.y+CAULDRON.BOTTOM*SCALE+.12,pot.z):position;
        if(used&&pot){p.x+=R+.2;p.y=pot.y+.35;}
        this.api.inventory().placeLoose({...item,count:left},p);
    }

    portion(hand,pot){
        const I=this.api.inventory(),flask=I.held[hand]?.item;
        if(flask?.kind!=='flask'||pot.st.phase!=='ready')return;
        const net=this.api.net();
        if(net?.isClient){
            const id=++this.spells._seq;
            this.pendingUses.set(id,{hand,flask});
            net.send({t:'opcauldron',mode:'dip',id,pot:pot.id});
        }else{
            const color=pot.st.color;
            this.fill(hand,takePortion(pot.st),color);
        }
        if(!net?.isClient)this.publish(pot);
    }

    fill(hand,recipe,color){
        const I=this.api.inventory(),flask=I.held[hand]?.item;
        if(flask?.kind!=='flask'||!recipe)return;
        I.release(hand);
        I.takeInHand({kind:'potion',uid:newUid(),rec:recipe,color},hand);
        const rest=(flask.count||1)-1;
        if(rest>0){
            const stack={...flask,count:rest};
            if(!I.storeItem(stack))I.placeLoose(stack,this.api.player().pos,.18);
        }
        this.api.hud('Колба наполнена зельем');
    }

    message(m,net){
        const {data}=m;
        if(net.isHost){
            const from=m.from,body=from&&this.spells._bodyOf(from);
            if(!body)return;
            if(m.mode==='forge'&&this.validForge(data)){
                const p=new Vector3(data.x,data.y,data.z);
                if(this.forging.has(data.id)||this.list.has(data.id))return;
                if(this.forging.size+this.list.size>=FORGE.MAX||p.distanceToSquared(body)>16**2||
                    !this.placeable(p)||Math.abs(p.y-this.api.cauldronFloor(p.x,p.z,p.y+.8))>.4){
                    net.sendTo(from,{t:'opcauldron',from:'H',mode:'reject',id:data.id});return;
                }
                this.beginForge({...data,by:from},true);
            }else if((m.mode==='ingredient'||m.mode==='dip')&&Number.isSafeInteger(m.id)){
                const key=from+':'+m.id,already=this.uses.get(key);
                if(already){net.sendTo(from,already.response);return;}
                const pot=this.list.get(m.pot);
                const near=pot&&pot.group.position.distanceToSquared(body)<4**2&&pot.tilt<.2;
                const used=near&&m.mode==='ingredient'&&typeof m.kind==='string'&&this.addIngredient(pot,m.kind);
                const color=pot?.st.color,recipe=near&&m.mode==='dip'?takePortion(pot.st):null;
                if(recipe)this.publish(pot);
                const response={t:'opcauldron',from:'H',mode:'used',id:m.id,pot:m.pot,used,recipe,color};
                this.uses.set(key,{time:this.clock,response});
                net.sendTo(from,response);
            }else if(m.mode==='move'&&validVector(m.p)&&Number.isFinite(m.tilt)){
                const pot=this.list.get(m.id);
                if(pot&&pot.group.position.distanceToSquared(body)<4**2&&Math.hypot(m.p[0]-pot.x,m.p[2]-pot.z)<.75)
                    this.move(pot,m.p[0],m.p[2],m.tilt);
            }
            return;
        }
        if(m.from!=='H')return;
        if(m.mode==='started'&&this.validForge(data))this.beginForge(data,false);
        if(m.mode==='state'&&typeof data?.id==='string'&&[data.x,data.y,data.z,data.yaw].every(Number.isFinite)){
            this.forging.delete(data.id);
            const index=this.forge.list.findIndex(job=>job.id===data.id);
            if(index>=0){
                const [job]=this.forge.list.splice(index,1);
                job.mine=false;this.forge._finish(job);
            }
            this.spawn(data);
        }
        if(m.mode==='reject'&&this.pending?.id===m.id)this.cancel();
        if(m.mode==='remove')this.remove(m.id,false);
        if(m.mode==='used'){
            const request=this.pendingUses.get(m.id);
            if(!request)return;
            this.pendingUses.delete(m.id);
            if(request.item)this.storeRemainder(request.item,request.position,this.list.get(m.pot),m.used);
            else if(this.api.inventory().held[request.hand]?.item===request.flask)this.fill(request.hand,m.recipe,m.color);
        }
    }

    blast(position,radius){
        if(this.api.net()?.isClient)return;
        for(const pot of this.list.values())if(pot.group.position.distanceTo(position)<radius){
            pot.tilt=Math.PI/2;pot.heating=false;
            if(spill(pot.st))this.spells.waterBurst(pot.group.position,.7,.9);
            this.place(pot);this.publish(pot);
        }
    }

    trackSubsidence(track){
        if(this.api.net()?.isClient)return;
        for(const pot of this.list.values())track(pot.x,pot.z,drop=>{
            pot.y-=drop;this.place(pot);this.publish(pot);
        });
    }

    remove(id,share=true){
        const pot=this.list.get(id);
        if(!pot)return false;
        pot.group.removeFromParent();
        pot.group.userData.one?.dispose();
        disposeModel(pot.group);
        this.list.delete(id);
        if(share)this.api.net()?.send({t:'opcauldron',mode:'remove',id});
        return true;
    }

    update(dt){
        this.clock+=dt;
        const net=this.api.net();
        if(this.pending&&!net?.isClient)this.cancel();
        if(!net?.isClient&&this.pendingUses.size){
            for(const request of this.pendingUses.values())if(request.item)this.storeRemainder(request.item,request.position,null,false);
            this.pendingUses.clear();
        }
        for(const [key,use] of this.uses)if(this.clock-use.time>15)this.uses.delete(key);
        this.forge.update(dt);
        for(const job of this.forge.list)if(job.group.visible)job.group.scale.multiplyScalar(SCALE);
        const player=this.api.player().pos;
        let nearest=null,distance=400;
        for(const pot of this.list.values()){
            const d=player.distanceToSquared(pot.group.position);
            pot.group.visible=d<160**2;
            if(!net?.isClient){
                const hot=pot.tilt<.2&&this.spells.campfires.some(({root:{position:p}})=>
                    (p.x-pot.x)**2+(p.y-pot.y)**2+(p.z-pot.z)**2<.85**2);
                if(hot!==pot.heating){pot.heating=hot;this.place(pot);this.publish(pot);}
                const event=stepBrew(pot.st,dt,Math.random,hot);
                if(event||((pot.st.phase==='water'||pot.st.phase==='brewing')&&(pot.sync+=dt)>2)){
                    pot.sync=0;this.publish(pot);
                }
            }else{
                const st=pot.st;
                st.heat=pot.heating&&st.water>=.3?Math.min(1,st.heat+dt/CAULDRON.BOIL_TIME):Math.max(0,st.heat-dt/CAULDRON.COOL_TIME);
                if(st.phase==='brewing')st.t=Math.min(st.t+dt,st.dur);
                if(st.phase==='water'&&st.win>0)st.win=Math.max(0,st.win-dt);
            }
            if(d<90**2)this.visual(pot,dt);
            if(d<distance){
                const status=brewBarState(pot.st,pot.heating,BREW_WINDOW);
                if(status){distance=d;nearest=status;}
            }
        }
        if(nearest||this.bar){this.bar||=new BrewBar();this.bar.show(nearest);}
        this.dip(dt);
        this.hands(dt);
    }

    move(pot,x,z,tilt){
        const y=this.api.cauldronFloor(x,z,pot.y+.5);
        if(Math.abs(y-pot.y)>.65||this.api.cauldronBlocked(new Vector3(x,y,z),R)||
            [...this.list.values()].some(other=>other!==pot&&Math.hypot(other.x-x,other.z-z)<2*R&&Math.abs(other.y-y)<HEIGHT))return false;
        Object.assign(pot,{x,y,z,tilt:Math.max(0,Math.min(Math.PI/2,tilt))});
        if(pot.tilt>=CAULDRON.SPILL_TILT){pot.heating=false;spill(pot.st);}
        this.place(pot);this.publish(pot);
        return true;
    }

    hands(dt){
        if(!this.list.size||!this.api.armsLive?.()||this.spells.me.dead){this.priorHands={};return;}
        const I=this.api.inventory(),s=this.spells,grips=[];
        for(const hand of ['L','R']){
            const grip=!I.held[hand]&&!(hand===I.main&&I.wandInHand())&&s.waterGrip(hand);
            const previous=this.priorHands[hand];
            this.priorHands[hand]=grip?.p;
            if(!grip||!previous)continue;
            const movement=grip.p.clone().sub(previous);
            if(movement.lengthSq()<.35**2)grips.push({...grip,movement});
        }
        if(grips.length!==2)return;
        for(const pot of this.list.values()){
            if(pot.group.position.distanceToSquared(this.api.player().pos)>5**2)continue;
            const contacts=grips.map(({p,open,movement})=>{
                const local=pot.group.worldToLocal(p.clone()),contact=handContact(local);
                if(!contact)return null;
                const dx=pot.x-p.x,dz=pot.z-p.z,l=Math.hypot(dx,dz)||1;
                return {contact,grip:!open&&contact!=='wall',d:[movement.x,movement.z],dy:movement.y,n:[dx/l,dz/l],high:local.y>CAULDRON.H*.72};
            });
            if(contacts.some(c=>!c))continue;
            let [dx,dz]=pushMove(contacts),tilt=pot.tilt;
            if(tilt>.05&&contacts.every(c=>c.grip)){
                tilt-=Math.max(0,contacts[0].dy+contacts[1].dy);
                if(tilt<.15)tilt=0;
                dx=dz=0;
            }else if(!tilt&&contacts.every(c=>c.high&&!c.grip)&&Math.hypot(dx,dz)>dt*1.8)tilt=Math.PI/2;
            if(Math.abs(dx)+Math.abs(dz)<.001&&tilt===pot.tilt)return;
            if(!this.move(pot,pot.x+dx,pot.z+dz,tilt))return;
            const net=this.api.net();
            if(net?.isClient&&this.clock-(this.lastHandSend??-Infinity)>.085){
                this.lastHandSend=this.clock;
                net.send({t:'opcauldron',mode:'move',id:pot.id,p:[pot.x,pot.y,pot.z],tilt:pot.tilt});
            }
            return;
        }
    }

    dip(dt){
        if(!this.list.size||this.spells.me.dead)return;
        for(const hand of ['L','R']){
            const entry=this.api.inventory().held[hand];
            const p=entry?.item.kind==='flask'?entry.model.getWorldPosition(new Vector3()):null;
            const pot=p&&this.opening(p,0);
            if(!pot||pot.st.phase!=='ready'||p.y>pot.group.position.y+surfaceY(pot.st)*SCALE+.15)continue;
            this.dipTime=(this.dipTime||0)+dt;
            if(this.dipTime>=.4){
                this.dipTime=-1;
                if(![...this.pendingUses.values()].some(u=>u.hand===hand))this.portion(hand,pot);
            }
            return;
        }
        this.dipTime=0;
    }

    visual(pot,dt){
        const {st,liquid,bubbles}=pot;
        liquid.visible=st.water>.05&&pot.tilt<.2;
        if(!liquid.visible){bubbles.count=0;return;}
        pot.t+=dt;
        const y=surfaceY(st),r=innerRadius(y);
        liquid.position.y=y+.009*Math.sin(pot.t*4);
        liquid.scale.set(r,r,1);
        const color=st.phase==='ready'?new Color(st.color):st.phase==='sludge'?sludgeColor:st.phase==='brewing'?hotColor:waterColor;
        liquid.material.color.lerp(color,Math.min(1,dt*3));
        liquid.material.emissive.copy(liquid.material.color).multiplyScalar(st.phase==='brewing'?.33:0);
        bubbles.count=Math.min(24,Math.floor((st.heat||0)*12)+(st.phase==='brewing'?8:0));
        const matrix=this.bubbleMatrix;
        for(let i=0;i<bubbles.count;i++){
            const a=i*2.4+pot.t*.7,rr=r*(.2+.6*((i*31)%19)/19),s=.06+.045*(.5+.5*Math.sin(i+pot.t*5));
            matrix.makeScale(s,s*.7,s).setPosition(Math.sin(a)*rr,y+.03,Math.cos(a)*rr);
            bubbles.setMatrixAt(i,matrix);
        }
        bubbles.instanceMatrix.needsUpdate=true;
    }
}
