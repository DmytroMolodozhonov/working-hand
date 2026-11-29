import { Vector3 } from 'three';
import { BLOCK } from '../src/world/Terrain.js';
import { irisOrder, passageSearch, Stitching, stitchHint } from '../src/game/Stitching.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';

const COST=SPELL_COST.Stitching;
const validVector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const validCell=c=>validVector(c)&&c.every(Number.isSafeInteger)&&Math.abs(c[0])<=620&&Math.abs(c[1])<400&&Math.abs(c[2])<=620;
const validPlane=p=>['x','y','z'].includes(p)||p&&['x','z'].includes(p.axis)&&
    Number.isFinite(p.slope)&&Math.abs(p.slope)<=1.05&&Number.isFinite(p.intercept);
const none=()=>BLOCK.AIR;

export class OpushkaStitching extends Stitching {
    constructor(spells) {
        const api=spells.api;
        super({
            scene:api.scene,spells:{spells:[]},
            duel:{_bodies:()=>this.bodies},
            terrain:{data:{get:(x,L,z)=>this.material(x,L,z),set:(x,L,z,material)=>{
                const cell={x,y:L-1.5,z,material};
                if(spells.breakthrough.add(cell))this.added.push(cell);
            }}},
            fx:{
                spark:(p,color,size,vel,life)=>spells.glow.spawn(p,vel,color,size*.64,life,{grav:0}),
                lightFlash:(p,color,intensity,life)=>spells.flash(p,color,intensity*.5,life),
            },
            sound:{
                playWhoosh:()=>spells.sound('gust',api.player().pos,.42),
                playSeal:p=>{
                    spells.sound('thud',p,.48);
                    spells.sound('sealChime',p,.8);
                },
            },
        });
        this.spells=spells;
        this.api=api;
        this.bodies=[];
        this.added=[];
        this.clock=0;
        this.last=-Infinity;
        this.requests=new Map();
        this.searches=new Map();
    }

    material(x,L,z) {
        const y=L-1;
        if(Math.abs(x)>620||Math.abs(z)>620||Math.abs(y)>399)return BLOCK.STONE;
        if(this.api.solid(x,y,z)>.03)return this.api.wallWorld.material(x,y,z);
        const raised=this.spells.breakthrough.bins.get(x+':'+z);
        if(raised)for(const cell of raised)if(y>cell.minY+.03&&y<cell.maxY-.03)return cell.material;
        return this.api.stitchMaterial?.(x,y,z)??BLOCK.AIR;
    }

    search(o,d) {
        const samples=new Map();
        return passageSearch((x,L,z)=>{
            const key=x+':'+L+':'+z;
            if(!samples.has(key))samples.set(key,this.material(x,L,z));
            return samples.get(key);
        },o,d);
    }

    cast() {
        if(this.pending||this.searches.has(this.spells._myId())||this.clock-this.last<1.5)return;
        const {spells,api}=this,net=api.net();
        const wand=api.wandHand?.()||'R',held=!spells.me.wandOut&&api.wandHeld?.()!==false;
        let aim;
        if(!api.armsLive()||held&&api.armRaised?.(wand))aim=spells.aim(false);
        else if(!held){
            const side=[wand,wand==='L'?'R':'L'].find(hand=>api.armRaised?.(hand));
            const grip=side&&spells.waterGrip(side);
            if(grip)aim={o:grip.p,d:grip.d};
        }
        if(!aim){api.hud('Поднимите руку или палочку и направьте её в проём');return;}
        const cost=spells.noHarm?0:COST;
        if(spells.mana<cost){api.hud('Не хватает маны');return;}
        if(net?.isClient){
            const id=++spells._seq;
            this.pending={id,cost};
            spells.mana-=cost;
            net.send({t:'opstitch',mode:'ask',id,o:aim.o.toArray(),d:aim.d.toArray()});
            return;
        }
        this.searches.set(spells._myId(),{solver:this.search(aim.o,aim.d),finish:plan=>{
            if(!plan.cells){api.hud(stitchHint(plan.why));return;}
            if(spells.me.dead||spells.me.stun>0||spells.me.frozen>0)return;
            if(spells.mana<cost){api.hud('Не хватает маны');return;}
            spells.mana-=cost;
            this.last=this.clock;
            this.begin(plan,spells._myId(),net);
            spells._succeeded('Stitching');
        }});
    }

    begin({cells,plane,block},by,net) {
        this.spells.noteInvisibleAction(by);
        this.showIris(irisOrder(none,cells,plane),block===BLOCK.WATER?BLOCK.STONE:block,true);
        net?.send({t:'opstitch',mode:'iris',by,plane,block,cells:cells.map(c=>[c.x,c.L,c.z])});
    }

    settle(ok,why) {
        const {cost}=this.pending;
        this.pending=null;
        if(ok){this.last=this.clock;this.spells._succeeded('Stitching');}
        else{
            this.spells.mana=Math.min(this.spells.maxMana,this.spells.mana+cost);
            this.api.hud(stitchHint(why));
        }
    }

    message(m,net) {
        if(net.isHost&&m.mode==='ask'&&Number.isSafeInteger(m.id)){
            const previous=this.requests.get(m.from);
            if(previous?.reply.id===m.id){net.sendTo(m.from,previous.reply);return;}
            const peer=this.api.remotes().get(m.from);
            const body=peer?.target&&!peer.dead?peer.P.pos:null;
            const o=validVector(m.o)?new Vector3(...m.o):null,d=validVector(m.d)?new Vector3(...m.d):null;
            const active=this.searches.get(m.from);
            if(active?.request===m.id)return;
            const finish=plan=>{
                const reply={t:'opstitch',mode:'reply',from:'H',id:m.id,ok:!!plan?.cells,why:plan?.why};
                this.requests.set(m.from,{time:this.clock,reply});
                net.sendTo(m.from,reply);
                if(plan?.cells)this.begin(plan,m.from,net);
            };
            if(active||!body||!o||!d||body.distanceToSquared(o)>=4**2||Math.abs(d.lengthSq()-1)>=.03||
                this.clock-(previous?.time??-Infinity)<1.5){finish(null);return;}
            this.searches.set(m.from,{request:m.id,solver:this.search(o,d.normalize()),finish});
            return;
        }
        if(!net.isClient||m.from!=='H')return;
        if(m.mode==='reply'&&this.pending?.id===m.id)this.settle(m.ok,m.why);
        if(m.mode==='iris'&&Array.isArray(m.cells)&&m.cells.length&&m.cells.length<=2000&&
            m.cells.every(validCell)&&validPlane(m.plane)&&Number.isInteger(m.block)){
            const cells=m.cells.map(([x,L,z])=>({x,L,z}));
            this.spells.noteInvisibleAction(m.by);
            this.showIris(irisOrder(none,cells,m.plane),m.block,false);
        }
    }

    update(dt) {
        this.clock+=dt;
        const net=this.api.net();
        if(this.pending&&!net?.isClient)this.settle(false);
        for(const [id,req] of this.requests)if(this.clock-req.time>12)this.requests.delete(id);
        if(this.searches.size){
            const deadline=performance.now()+2;
            for(const [by,search] of [...this.searches]){
                let next;
                do{next=search.solver.next();}while(!next.done&&performance.now()<deadline);
                this.searches.delete(by);
                if(next.done)search.finish(next.value);
                else this.searches.set(by,search);
                if(performance.now()>=deadline)break;
            }
        }
        const effects=this.game.spells.spells;
        if(!effects.length)return;
        if(!net?.isClient)this.bodies=this.spells._targets().map(target=>{
            const p=target.base||target.pg?.pos||target.c;
            return {a:p,b:{x:p.x,y:p.y+(target.h||.8),z:p.z},r:target.r};
        });
        for(let i=effects.length-1;i>=0;i--){
            const effect=effects[i];
            effect.life-=dt;
            if(effect.life>0)effect.onUpdate(effect,dt);
            if(effect.life<=0){effect.onEnd();effects.splice(i,1);}
        }
        if(this.added.length){
            for(let i=0;i<this.added.length;i+=120)net?.send({t:'opwallrise',mode:'cells',add:this.added.slice(i,i+120),remove:[]});
            this.added.length=0;
        }
        this.bodies.length=0;
    }
}
