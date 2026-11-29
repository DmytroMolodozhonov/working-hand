import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { ALIVE, aliveDamage, isFireDamage, LivingTrees, livingTreeModel, treeFollowPlan } from '../src/game/LivingTrees.js';
import { layInGrave, SKEL, skeletonDamage, skeletonModel } from '../src/game/Skeletons.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { disposeModel } from '../src/game/ItemTypes.js';

const up = new Vector3(0,1,0);
const vector = value => Array.isArray(value) && value.length===3 && value.every(Number.isFinite);
const normalSpell = 'Alive';

export class OpushkaAlive {
    constructor(spells) {
        this.spells = spells;
        this.api = spells.api;
        this.actors = new Map();
        this.graves = new Map();
        this.opened = new Set();
        this.dug = new Set();
        this.clock = 0;
        this.orders = new Map();
        this.logs = new Map();
        const api = this.api;
        this.animation = new LivingTrees({
            scene: api.scene,
            sound: { playBoneClack: (p,volume) => spells.sound('hit',p,volume), playMagic: (p,volume) => spells.sound('shield',p,volume) },
            fx: {
                spark: (p,color,size,v,life) => spells.glow.spawn(p,v,color,size,life),
                glow: { spawn: (x,y,z,vx,vy,vz,color,size,life) =>
                    spells.glow.spawn(new Vector3(x,y,z),new Vector3(vx,vy,vz),color,size,life) },
                debris: { spawn: (x,y,z,vx,vy,vz,color,size,life) =>
                    spells.glow.spawn(new Vector3(x,y,z),new Vector3(vx,vy,vz),color,size,life,{ grav: 7 }) },
            },
        });
    }

    get drain() {
        const me = this.spells._myId();
        let rate=0;
        for(const actor of this.actors.values())if(actor.by===me&&(actor.phase==='rise'||actor.phase==='alive')) {
            rate+=actor.max?ALIVE.MAX_DRAIN:ALIVE.DRAIN;
        }
        return rate;
    }

    get mine() { return this.drain>0; }

    addGraves(centres) {
        const stone = new MeshStandardMaterial({ color: 0x656962, roughness: .92 });
        const dirt = new MeshStandardMaterial({ color: 0x5c5137, roughness: 1 });
        const face = new BoxGeometry(.56,.72,.13);
        const mound = new BoxGeometry(.82,.12,1.85);
        for (const [id, x, z, yaw, y] of centres) {
            const model = new Group();
            model.position.set(x,y,z);
            model.rotation.y=yaw;
            const marker=new Mesh(face,stone), earth=new Mesh(mound,dirt);
            marker.position.set(0,.26,-.88);
            marker.rotation.z=.055;
            marker.castShadow=marker.receiveShadow=true;
            earth.position.y=.025;
            earth.receiveShadow=true;
            model.add(marker,earth);
            this.api.scene.add(model);
            this.graves.set(id,{id,p:model.position.clone(),yaw,earth});
        }
    }

    find(o,d,by) {
        let nearest=null, rank=Infinity;
        const consider=(candidate, centre, tree) => {
            const delta=centre.clone().sub(o), distance=delta.length();
            if (distance>ALIVE.AIM || distance<.05) return;
            const angle=d.angleTo(delta);
            if (angle>ALIVE.AIM_SLACK+(tree?.r||.25)/distance) return;
            const score=distance+angle*18;
            if (score>=rank) return;
            const obstruction=this.spells._worldHit(o,centre,0);
            if ((obstruction && (!tree||obstruction.tree?.i!==tree.i)) ||
                this.spells._shieldHit(o,centre,by,true)) return;
            nearest=candidate;
            rank=score;
        };
        for (const tr of this.api.aliveTrees(o.x,o.z,ALIVE.AIM)) {
            if (tr.fell || tr.sap) continue;
            const p=new Vector3(tr.x,tr.y,tr.z);
            // A wand aimed at bark may intersect anywhere along a tall trunk.
            const along=((tr.x-o.x)*d.x+(tr.z-o.z)*d.z)/Math.max(.01,d.x*d.x+d.z*d.z);
            const height=Math.max(.2,Math.min(tr.h-.2,o.y+d.y*along-tr.y));
            consider({tree:tr.i,p},p.clone().addScaledVector(up,height),tr);
        }
        for (const grave of this.graves.values()) {
            if (!this.opened.has(grave.id)) consider({grave:grave.id,p:grave.p},grave.p.clone().addScaledVector(up,.46));
        }
        return nearest;
    }

    cast(name=normalSpell) {
        const { spells,api } = this, net=api.net(), by=spells._myId();
        if (this.pending || this.mine) { api.hud('Ваш слуга уже ожил. Скажите «Стоп», чтобы отпустить его'); return; }
        if (api.armRaised(api.wandHand())===false) { api.hud('Поднимите руку и укажите на дерево или могилу'); return; }
        const {o,d}=spells.aim(false), target=this.find(o,d,by);
        if (!target) { api.hud('Укажите на дерево или могилу'); return; }
        const max=name==='AliveMaxima';
        const cost=spells.noHarm?0:SPELL_COST[name];
        if (spells.mana<cost) { api.hud('Для «'+(max?'Alive Максима':'Alive')+'» нужно '+cost+' маны'); return; }
        const id=++spells._seq;
        spells.mana-=cost;
        if (net?.isClient) {
            this.pending={id,cost,at:this.clock+4};
            net.send({t:'opalive',mode:'ask',id,max,o:o.toArray(),d:d.toArray()});
        } else this.wake(target,by,id,max);
    }

    group(target) {
        if(target.grave){
            const cemetery=id=>id.slice(0,id.lastIndexOf('-'));
            const neighbours=[...this.graves.values()]
                .filter(grave=>grave.id!==target.grave&&cemetery(grave.id)===cemetery(target.grave)&&!this.opened.has(grave.id))
                .map(grave=>({grave:grave.id,p:grave.p}));
            return [target,...neighbours];
        }
        const around=this.api.aliveTrees(target.p.x,target.p.z,ALIVE.MAX_R)
            .filter(tree=>tree.i!==target.tree&&!tree.sap&&!tree.fell)
            .map(tree=>({tree:tree.i,p:new Vector3(tree.x,tree.y,tree.z)}))
            .sort((a,b)=>a.p.distanceToSquared(target.p)-b.p.distanceToSquared(target.p));
        return [target,...around.slice(0,ALIVE.MAX_N-1)];
    }

    wake(target,by,id,max=false) {
        const body=this.spells._bodyOf(by);
        const list=max?this.group(target):[target];
        let accepted=false;
        for(const [i,entry] of list.entries()){
            const {p}=entry;
            const yaw=entry.grave?this.graves.get(entry.grave).yaw:Math.atan2(p.x-body.x,p.z-body.z);
            const data={...entry,p:p.toArray(),yaw,by,id,max,first:!accepted,delay:i*.28};
            if(!this.spawn(data))continue;
            accepted=true;
            this.api.net()?.send({t:'opalive',mode:'wake',...data});
        }
        return accepted;
    }

    spawn(data, sync = false) {
        const {api,spells}=this;
        const key=data.by+':'+data.id+':'+(data.grave??data.tree);
        if (this.actors.has(key)) return null;
        const skel=typeof data.grave==='string', grave=skel&&this.graves.get(data.grave);
        const own=!skel&&api.treeLook(data.tree,data.yaw);
        if ((!skel&&!own)||(skel&&!grave)) return null;
        const model=skel?skeletonModel(data.id):livingTreeModel({ h:own.height },own);
        if (skel) {
            model.scale.setScalar(.63);
            layInGrave(model,.65,-.33);
            this.open(grave.id);
        } else {model.userData.originalHeight=own.height;api.treeAwake(data.tree);}
        model.position.fromArray(data.p);
        model.rotation.y=data.yaw;
        api.scene.add(model);
        const t={...data,key,model,skel,d:{x:data.p[0],y:data.p[1],z:data.p[2]},hp:ALIVE.HP,
            phase:'rise',form:-(data.delay||0)/(skel?SKEL.RISE:ALIVE.GROW),theta:0,omega:0,walkT:0,speed:0,burnT:0,pt:0,swing:null,swingSide:0,nextSwing:this.clock,
            lastSent:this.clock};
        this.actors.set(key,t);
        if (!sync) {
            spells.flash(model.position.clone().addScaledVector(up,.8),0x9bff75,.95,.24);
            spells.sound('shield',model.position,.55);
            spells.noteInvisibleAction(data.by);
            if (data.first && data.by===spells._myId()) {
                const name=data.max?'AliveMaxima':normalSpell;
                this.pending=null;
                spells._succeeded(name);
                spells.recordDarkCast(name);
            }
        }
        return t;
    }

    open(id) {
        const grave=this.graves.get(id);
        if (!grave || this.opened.has(id)) return;
        this.opened.add(id);
        grave.earth.position.y=-.055;
        grave.earth.scale.y=.45;
    }

    dig(id) {
        const grave=this.graves.get(id);
        if (!grave||this.dug.has(id)) return;
        this.dug.add(id);
        const {x,y,z}=grave.p;
        this.api.dent(x,z,1.12,.40,y);
    }

    attack() {
        const {spells,api}=this, net=api.net(), by=spells._myId();
        if (!this.mine) return false;
        const {o,d}=spells.aim(false);
        if (net?.isClient) net.send({t:'opalive',mode:'order',o:o.toArray(),d:d.toArray()});
        else this.order(by,o,d);
        return true;
    }

    order(by,o,d) {
        let rank=Infinity, victim;
        for (const body of this.spells._targets()) {
            const id=this.who(body), distance=o.distanceTo(body.c);
            if (id===by || distance>ALIVE.RANGE) continue;
            const angle=d.angleTo(body.c.clone().sub(o));
            const score=angle*30+distance;
            if (angle>.42 || score>=rank || this.spells._worldHit(o,body.c,0)) continue;
            victim=id;
            rank=score;
        }
        if (victim) this.defend(by,victim);
    }

    who(t) {
        return t.kind==='me'?this.spells._myId():t.id||'pig:'+t.i;
    }

    defend(by,victim) {
        if (by!==victim && victim) this.orders.set(by,{victim,until:this.clock+12});
    }

    step(t,dt) {
        const {spells,api}=this, p=t.model.position, master=spells._bodyOf(t.by);
        const noCaster=!master || api.remotes().get(t.by)?.dead || t.by===spells._myId() && spells.me.dead;
        if (t.phase==='rise') {
            t.form=Math.min(1,t.form+dt/(t.skel?SKEL.RISE:ALIVE.GROW));
            if (t.form===1) t.phase='alive';
        }
        if ((t.phase==='rise'||t.phase==='alive') && (noCaster||master.distanceTo(p)>ALIVE.RANGE)) this.end(t);
        if (t.phase==='alive'&&!t.massLift) {
            const order=this.orders.get(t.by);
            const target=order&&spells._targets().find(b=>this.who(b)===order.victim);
            const distance=target?.c.distanceTo(p)??Infinity;
            const follow=treeFollowPlan(p,master,1,t.skel?SKEL.KEEP:undefined);
            const reach=t.skel?SKEL.REACH:ALIVE.REACH;
            const towards=(distance<ALIVE.RANGE?target.c.clone():new Vector3(follow.x,p.y,follow.z)).sub(p).setY(0);
            const walk=distance>reach&&(distance<ALIVE.RANGE||towards.lengthSq()>.08);
            const rate=t.skel?(target?SKEL.RUN:SKEL.SPEED):(target?ALIVE.RUN:ALIVE.SPEED);
            t.speed=walk?rate:0;
            if (towards.lengthSq()>.0001) t.model.rotation.y=Math.atan2(-towards.x,-towards.z);
            if (walk) {
                const next=p.clone().addScaledVector(towards.normalize(),dt*t.speed);
                const floor=api.liftFloor(next.x,next.z,p.y+.6);
                const knee=t.skel ? .5 : .86;
                if (Math.abs(floor-p.y)<1.15 && !spells._worldHit(p.clone().addScaledVector(up,knee),next.clone().addScaledVector(up,knee),.15)) {
                    p.set(next.x,floor,next.z);
                } else t.speed=0;
            }
            if (target&&distance<=reach&&this.clock>=t.nextSwing&&!t.swing) {
                t.swing={t:0,target:this.who(target)};
                t.swingSide=1-t.swingSide;
                t.nextSwing=this.clock+ALIVE.SWING_GAP;
            }
            if (t.swing) {
                const swing=t.swing;
                swing.t+=dt/ALIVE.SWING;
                if (!swing.hit&&swing.t>=.48) {
                    swing.hit=true;
                    if (target&&this.who(target)===swing.target&&distance<reach+.55) this.strike(t,target);
                }
                if (swing.t>=1)t.swing=null;
            }
        }
        if (t.burnT>0) {
            t.burnT=Math.max(0,t.burnT-dt);
            t.hp-=dt*ALIVE.BURN_DPS;
            if(t.hp<=0&&t.phase==='alive')this.end(t,'burn');
        }
        if (t.phase==='stiff'||t.phase==='fall'||t.phase==='burn') {
            t.pt+=dt;
            if (t.phase==='stiff') {
                const duration=t.skel?ALIVE.STIFFEN*.6:ALIVE.STIFFEN;
                t.form=Math.max(0,t.form-dt/duration);
                if(t.form===0)this.end(t,'fall');
            } else if(t.phase==='fall') {
                if(t.skel)t.theta=Math.min(1,t.theta+dt/SKEL.COLLAPSE);
                else {
                    const height=t.model.userData.originalHeight||8;
                    t.omega+=1.5*9.8/Math.max(4,height*.8)*Math.sin(t.theta)*dt;
                    t.theta=Math.min(Math.PI/2,t.theta+t.omega*dt);
                }
                if(t.theta>=(t.skel?1:Math.PI/2)){this.finish(t);return;}
            } else if(t.pt>=ALIVE.COLLAPSE){this.finish(t);return;}
        }
        if (t.phase==='rise'&&t.skel&&t.form>=SKEL.OPEN&&!t.dug) {
            t.dug=true;
            this.dig(t.grave);
            api.net()?.send({t:'opalive',mode:'dug',grave:t.grave});
        }
        if (this.clock>=t.lastSent) {
            t.lastSent=this.clock+.20;
            api.net()?.send({t:'opalive',mode:'pose',key:t.key,p:p.toArray(),yaw:t.model.rotation.y,
                form:t.form,theta:t.theta,phase:t.phase,pt:t.pt,speed:t.speed,burnT:t.burnT,
                side:t.swingSide,swing:t.swing?.t});
        }
    }

    strike(t,target) {
        const {spells,api}=this;
        const from=t.model.position.clone().addScaledVector(up,t.skel ? .8 : 1.15);
        if (spells._worldHit(from,target.c,0)||spells._shieldHit(from,target.c,t.by,true))return;
        const d=target.c.clone().sub(from).setY(0).normalize(), hp=ALIVE.DMG;
        const impact={hp,push:2.6,up:.8};
        if (target.npc) api.village()?.hit(target.npc,hp,d,t.key,impact);
        else if (target.pg) {
            const pig=target.pg;
            pig.hp=(pig.hp??20)-hp;
            if(pig.hp<=0){pig.dead=true;pig.ko=1e9;pig.deadAt=performance.now();}
        } else if (target.kind==='me')spells.hurtMe('SwordStrike',d,t.key,impact);
        else api.net()?.send({t:'opalive',mode:'strike',who:target.id,by:t.key,d:d.toArray(),hp});
        spells.sound('hit',target.c,.78);
    }

    collide(p) {
        for(const t of this.actors.values()){
            if(t.phase!=='rise'&&t.phase!=='alive')continue;
            const body=t.model.position, radius=(t.skel ? .48:1.05)+.28;
            if(Math.abs(body.y-p.y)>1.4)continue;
            const dx=p.x-body.x,dz=p.z-body.z,d=Math.hypot(dx,dz);
            if(d>1e-4&&d<radius){p.x=body.x+dx*radius/d;p.z=body.z+dz*radius/d;}
        }
    }

    targets() {
        const list=[];
        for (const actor of this.actors.values()) {
            if (actor.phase!=='alive'&&actor.phase!=='rise') continue;
            const p=actor.model.position;
            list.push({kind:'undead',undead:actor,id:actor.key,base:p,c:p.clone().addScaledVector(up,actor.skel ? .95 : 2),
                h:actor.skel?1.7:4,r:actor.skel ? .31 : 1.05});
        }
        return list;
    }

    hit(t,spell,damage) {
        if (this.api.net()?.isClient||t.phase==='fall'||t.phase==='burn')return false;
        const amount=spell==='Nihilis' ? t.hp : t.skel?skeletonDamage(spell,damage):aliveDamage(spell,damage);
        if (!amount)return false;
        t.hp-=amount;
        if (isFireDamage(spell)) t.burnT=ALIVE.BURN;
        if (t.hp<=0)this.end(t,isFireDamage(spell)?'burn':'fall');
        return true;
    }

    burst(point,radius,spell,damage) {
        for (const body of this.targets()) if (point.distanceToSquared(body.c)<(radius+body.r)**2 &&
            !this.spells._worldHit(point,body.c,0)) this.hit(body.undead,spell,damage);
    }

    end(t,phase='stiff') {
        t.phase=phase;
        t.pt=0;
        if(phase==='fall'){t.theta=t.skel?0:.04;t.omega=0;}
        t.speed=0;
        t.swing=null;
    }

    finish(t,publish=true,final=null) {
        const p=final?new Vector3(...final):t.model.position.clone();
        if (!t.skel&&t.phase==='fall')this.layTree(t.tree,p,t.model.rotation.y);
        this.actors.delete(t.key);
        if(t.skel&&t.phase==='fall') this.remains(t);
        else this.clearModel(t.model);
        if(publish) this.api.net()?.send({t:'opalive',mode:'end',key:t.key,phase:t.phase,p:p.toArray(),yaw:t.model.rotation.y});
    }

    remains(t) {
        this.animation._pose(t,0);
        const rest=this.remainsList ||= [];
        rest.push({model:t.model,until:this.clock+40});
        if(rest.length>12)this.clearModel(rest.shift().model);
    }

    clearModel(model) {
        model.removeFromParent();
        model.traverse(node=>{
            if (node.userData.aliveShared) {node.dispose?.();node.geometry=null;node.material=null;}
        });
        disposeModel(model);
    }

    layTree(tree,p,yaw) {
        if(this.logs.has(tree))return;
        this.api.treeFall(tree,p,yaw);
        this.logs.set(tree,{p:p.toArray(),yaw});
        if(this.logs.size>24)this.logs.delete(this.logs.keys().next().value);
    }

    release(by=this.spells._myId()) {
        const net=this.api.net();
        if(net?.isClient) {
            if(this.mine)net.send({t:'opalive',mode:'release'});
            return;
        }
        for(const t of this.actors.values())if(t.by===by&&(t.phase==='rise'||t.phase==='alive'))this.end(t);
        this.orders.delete(by);
    }

    update(dt) {
        const {spells,api}=this, net=api.net();
        this.clock+=dt;
        if(this.pending&&(!net?.isClient||this.clock>=this.pending.at))this.refund();
        for(const t of this.actors.values()) {
            if(!net?.isClient)this.step(t,dt);
            else if(t.to)t.model.position.lerp(t.to,1-Math.exp(-dt*10));
            if(this.actors.has(t.key))this.animation._pose(t,dt);
        }
        const drain=this.drain;
        if(drain&&!spells.noHarm){
            spells.mana=Math.max(0,spells.mana-dt*drain);
            if(spells.mana<=0)this.release();
        }
        for (const [by, order] of this.orders) if(order.until<=this.clock)this.orders.delete(by);
        this.remainsList=this.remainsList?.filter(entry=>{
            if(entry.until>this.clock)return true;
            this.clearModel(entry.model);
            return false;
        });
    }

    refund() {
        this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+this.pending.cost);
        this.pending=null;
    }

    message(m,net) {
        const {spells,api}=this;
        if(net.isHost) {
            const peer=api.remotes().get(m.from);
            if(m.mode==='release'){this.release(m.from);return;}
            if(!peer?.target||peer.dead||!vector(m.o)||!vector(m.d))return;
            const o=new Vector3(...m.o),d=new Vector3(...m.d);
            if(o.distanceToSquared(peer.P.pos)>16||Math.abs(d.lengthSq()-1)>.04)return;
            const active=[...this.actors.values()].some(t=>t.by===m.from&&(t.phase==='alive'||t.phase==='rise'));
            if(m.mode==='order'&&active)this.order(m.from,o,d);
            if(m.mode==='ask'&&!active&&Number.isSafeInteger(m.id)) {
                const target=this.find(o,d,m.from);
                if(target&&this.wake(target,m.from,m.id,m.max===true))return;
                net.sendTo(m.from,{t:'opalive',from:'H',mode:'reject',id:m.id});
            }
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reject'&&this.pending?.id===m.id)this.refund();
        if(m.mode==='strike'&&m.who===spells._myId()&&vector(m.d)&&m.hp===ALIVE.DMG) {
            spells.hurtMe('SwordStrike',new Vector3(...m.d),m.by,{hp:m.hp,push:2.6,up:.8});
        }
        if(m.mode==='wake'&&vector(m.p)&&Number.isFinite(m.yaw))this.spawn(m,m.sync===true);
        if(m.mode==='log'&&vector(m.p)&&Number.isInteger(m.tree)&&Number.isFinite(m.yaw))this.layTree(m.tree,new Vector3(...m.p),m.yaw);
        if(m.mode==='opened')this.open(m.grave);
        if(m.mode==='dug')this.dig(m.grave);
        const t=this.actors.get(m.key);
        if(!t||!vector(m.p))return;
        if(m.mode==='end') {
            t.phase=m.phase;
            t.model.rotation.y=m.yaw;
            t.theta=t.skel?1:Math.PI/2;
            this.finish(t,false,m.p);
        } else if(m.mode==='pose') {
            t.to ||= new Vector3();
            t.to.fromArray(m.p);
            t.model.rotation.y=m.yaw;
            for(const k of ['form','theta','phase','pt','speed','burnT'])t[k]=m[k];
            t.swingSide=m.side;
            t.swing=Number.isFinite(m.swing)?{t:m.swing}:null;
        }
    }

    sync(id,net) {
        for (const grave of this.opened)net.sendTo(id,{t:'opalive',from:'H',mode:'opened',grave});
        for (const grave of this.dug)net.sendTo(id,{t:'opalive',from:'H',mode:'dug',grave});
        for (const [tree,record] of this.logs)net.sendTo(id,{t:'opalive',from:'H',mode:'log',tree,...record});
        for(const t of this.actors.values())net.sendTo(id,{t:'opalive',from:'H',mode:'wake',
            id:t.id,by:t.by,tree:t.tree,grave:t.grave,max:t.max,p:t.model.position.toArray(),yaw:t.model.rotation.y,sync:true});
    }

    snapshot() {
        const logs=new Map(this.logs);
        for(const t of this.actors.values())if(!t.skel&&t.phase!=='burn'){
            logs.set(t.tree,{p:t.model.position.toArray(),yaw:t.model.rotation.y});
        }
        return { opened:[...this.opened],dug:[...this.dug],logs:[...logs].slice(-24) };
    }

    restore(state) {
        for(const id of state?.opened||[])this.open(id);
        for(const id of state?.dug||[])if(this.graves.has(id))this.dug.add(id);
        for(const [i,record] of state?.logs||[])if(Number.isInteger(i)&&vector(record?.p)&&Number.isFinite(record.yaw))this.layTree(i,new Vector3(...record.p),record.yaw);
    }
}
