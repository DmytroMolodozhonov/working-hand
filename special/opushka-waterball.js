import * as THREE from 'three';
import { WATER, radiusOf } from '../src/game/WaterMagic.js';
import { createWaterMaterial } from '../src/fx/WaterMaterial.js';
import { WaterFlow } from '../src/fx/WaterFlow.js';
import { OpushkaWaterForms } from './opushka-water-forms.js';

const V3=THREE.Vector3, SCALE=.60;
const round=v=>Math.round(v*1000)/1000;
const ease=t=>t*t*(3-2*t);

export class OpushkaWaterball {
    constructor({scene,waterAt,grip,trace,splash,impact,net,remotes,body,solid,catchWater}) {
        Object.assign(this,{scene,waterAt,grip,trace,splash,impact,net,remotes,body,solid,catchWater});
        this.geometry=new THREE.SphereGeometry(1,32,20);
        this.liquid=createWaterMaterial();
        this.ice=createWaterMaterial({ice:true});
        this.flow=new WaterFlow(scene,{maxVerts:1800,radial:7});
        this.forms=new OpushkaWaterForms(this);
        this.ball=this.makeBall(this.liquid);
        this.ball.visible=false;
        this.drops=[];
        this.peers=new Map();
    }

    makeBall(material) {
        const mesh=new THREE.Mesh(this.geometry,material);
        mesh.renderOrder=2;
        this.scene.add(mesh);
        return mesh;
    }

    source(point,reach) {
        if(point.y>WATER.ABOVE_MAX*SCALE||point.y< -1.2)return null;
        let best=null, distance=reach**2;
        for(let z=-Math.ceil(reach);z<=reach;z++)for(let x=-Math.ceil(reach);x<=reach;x++){
            const d=x*x+z*z;
            if(d>distance||!this.waterAt(point.x+x,point.z+z))continue;
            distance=d;
            best=new V3(point.x+x,.04,point.z+z);
        }
        return best;
    }

    start() {
        if(this.state)return false;
        let chosen;
        for(const side of ['R','L']){
            const hand=this.grip(side);
            if(!hand)continue;
            const where=hand.p.clone().addScaledVector(hand.d,(WATER.HOLD+.8)*SCALE);
            const source=this.source(where,WATER.REACH*SCALE);
            if(!source)continue;
            const score=source.distanceToSquared(where)+Math.abs(hand.d.y)*1.5;
            if(!chosen||score<chosen.score)chosen={side,source,score};
        }
        if(!chosen)return false;
        const {source,side}=chosen;
        this.state={source,side,volume:WATER.START_VOLUME,radius:.1,age:0,samples:[],
            vel:new V3(),pos:source.clone(),feed:0,feedCheck:0};
        this.ball.visible=true;
        this.ball.position.copy(source);
        this.ball.scale.setScalar(.1);
        return true;
    }

    grow() {
        const s=this.state;
        if(!s||s.volume>=WATER.MAX_VOLUME)return false;
        s.volume=Math.min(WATER.MAX_VOLUME,s.volume+WATER.MAXIMA_ADD);
        s.stream=this.source(s.pos,WATER.FEED_SOURCE*SCALE);
        s.feed=.9;
        return true;
    }

    form() {
        const s=this.state;
        if(!s||s.forming)return false;
        s.forming=true;
        return true;
    }

    pose() {
        const s=this.state;
        return s?[...s.pos.toArray().map(round),round(s.radius)]:undefined;
    }

    drop(frozen=false,velocity=null) {
        const s=this.state;
        if(!s)return false;
        if(s.forming)this.forms.finish(this.forms.localId(),frozen,true);
        this.state=null;
        this.ball.visible=false;
        if(s.age<WATER.RISE_TIME){
            this.splash(s.pos,s.radius,false);
            return true;
        }
        const vel=velocity||(frozen?new V3(0,-.5,0):s.vel.clone().multiplyScalar(.35));
        if(s.volume<.27)return true;
        const drop=this.addDrop(s.pos.clone(),vel,s.radius,frozen,this.net()?.localId||'me');
        this.net()?.send({t:'opwater-drop',p:s.pos.toArray().map(round),v:vel.toArray().map(round),r:round(s.radius),ice:drop.frozen},true);
        return true;
    }

    addDrop(pos,vel,radius,frozen,by) {
        const mesh=this.makeBall(frozen?this.ice:this.liquid);
        mesh.position.copy(pos);
        mesh.scale.setScalar(radius);
        const drop={pos,vel,radius,frozen,by,mesh,hit:new Set(),age:0,rest:false};
        this.drops.push(drop);
        if(this.drops.length>WATER.MAX_RESTING)this.drops.shift().mesh.removeFromParent();
        return drop;
    }

    update(dt) {
        this.flow.begin(dt);
        const s=this.state;
        if(s){
            const hand=this.grip(s.side);
            if(!hand){
                s.lost=(s.lost||0)+dt;
                s.samples.length=0;
                if(s.lost>.28)this.drop();
            }
            else{
                s.lost=0;
                s.age+=dt;
                s.feed=Math.max(0,s.feed-dt);
                const radius=radiusOf(s.volume)*SCALE;
                s.radius+=(radius-s.radius)*(1-Math.exp(-dt*5));
                const before=s.pos.clone(), target=hand.p.clone().addScaledVector(hand.d,WATER.HOLD*SCALE*.6).add(new V3(0,.50+s.radius*.32,0));
                if(s.age<WATER.RISE_TIME){
                    s.pos.copy(s.source).lerp(target,ease(s.age/WATER.RISE_TIME));
                    this.flow.stream(s.source,s.pos,s.radius*.19,{strands:1,phase:s.age});
                }else{
                    s.pos.lerp(target,1-Math.exp(-dt*8));
                    this.feedFromOtherHand(s,dt);
                    if(s.feed>0&&s.stream)this.flow.stream(s.stream,s.pos,s.radius*.14,{strands:1,phase:s.age});
                    if(s.forming){
                        this.forms.paint(s,this.body(),this.solid);
                        const last=this.forms.pose();
                        if(last&&s.radius>.09&&last.distanceToSquared(s.pos)>.025)this.flow.stream(s.pos,last,s.radius*.20,{strands:1,lift:.03});
                    }
                }
                s.vel.copy(s.pos).sub(before).divideScalar(Math.max(.001,dt));
                this.ball.position.copy(s.pos);
                this.ball.scale.setScalar(s.radius);
                if(hand.relative){
                    s.samples.push({t:s.age,p:hand.relative});
                    while(s.samples.length>1&&s.age-s.samples[0].t>WATER.DROP_WINDOW)s.samples.shift();
                    const oldest=s.samples[0],motion=hand.relative.clone().sub(oldest.p);
                    if(s.age>WATER.RISE_TIME+WATER.GRACE && motion.length()>WATER.DROP_DISTANCE*SCALE){
                        this.drop(false,motion.multiplyScalar(.35/Math.max(.045,s.age-oldest.t)).clampLength(0,12));
                    }
                }
            }
        }
        this.flow.end();
        if(this.forms.frozen.length||this.forms.paintings.size)this.forms.update(dt);
        for(const material of [this.liquid,this.ice])material.userData.uniforms.uTime.value+=dt;
        for(const drop of this.drops){
            if(drop.melt){
                drop.melt.left=Math.max(0,drop.melt.left-dt);
                drop.radius=drop.melt.radius*drop.melt.left/drop.melt.duration;
                drop.mesh.scale.setScalar(drop.radius);
                if(!drop.melt.left){this.splash(drop.pos,drop.melt.radius,false);drop.done=true;continue;}
            }
            if(drop.rest)continue;
            const before=drop.pos.clone();
            drop.age+=dt;
            drop.vel.y-=9.8*dt;
            drop.pos.addScaledVector(drop.vel,dt);
            if(this.catchWater?.(drop)){drop.done=true;continue;}
            const hit=this.trace(before,drop.pos,drop.radius);
            if(hit)drop.pos.copy(hit.p).addScaledVector(hit.n||new V3(0,1,0),.025);
            if(drop.vel.lengthSq()>9)this.impact(drop,before);
            drop.mesh.position.copy(drop.pos);
            if(hit){
                this.splash(drop.pos,drop.radius,drop.frozen);
                if(drop.frozen&&hit.kind!=='water'){
                    if(hit.n?.y>.55)drop.rest=true;
                    else if(hit.n?.lengthSq()>0)drop.vel.reflect(hit.n).multiplyScalar(.42);
                    else drop.done=true;
                }
                else drop.done=true;
            }
            if(drop.age>6&&!drop.rest)drop.done=true;
        }
        this.drops=this.drops.filter(drop=>{
            if(drop.done)drop.mesh.removeFromParent();
            return !drop.done;
        });
        const remotes=this.remotes();
        for(const [id,mesh] of this.peers)if(!remotes.get(id)?.waterBall){
            mesh.removeFromParent();
            this.peers.delete(id);
        }
        for(const [id,remote] of remotes){
            const seen=remote.waterBall;
            if(!seen)continue;
            let mesh=this.peers.get(id);
            if(!mesh){
                mesh=this.makeBall(this.liquid);
                mesh.position.copy(seen.pos);
                this.peers.set(id,mesh);
            }
            mesh.position.lerp(seen.pos,1-Math.exp(-dt*15));
            mesh.scale.setScalar(seen.radius);
        }
    }

    feedFromOtherHand(s,dt) {
        if(s.volume>=WATER.MAX_VOLUME)return;
        const hand=this.grip(s.side==='L'?'R':'L');
        if(!hand?.open||hand.p.distanceToSquared(s.pos)>(WATER.FEED_REACH*SCALE+s.radius)**2)return;
        if((s.feedCheck-=dt)<=0){
            s.feedCheck=.35;
            s.otherSource=this.source(s.pos,WATER.FEED_SOURCE*SCALE);
        }
        if(!s.otherSource)return;
        s.volume=Math.min(WATER.MAX_VOLUME,s.volume+WATER.FEED_RATE*dt);
        s.stream=s.otherSource;
        s.feed=.35;
    }

    iceFloor(x,z,y,base) {
        let floor=base;
        for(const {pos,radius} of this.iceBodies()){
            const sq=(pos.x-x)**2+(pos.z-z)**2;
            if(sq>=radius**2)continue;
            const top=pos.y+Math.sqrt(radius**2-sq);
            if(top<=y+.45&&top>floor)floor=top;
        }
        return floor;
    }

    *iceBodies() {
        for(const drop of this.drops)if(drop.rest)yield drop;
        yield* this.forms.solidBlobs();
    }

    shatter(point,radius) {
        this.forms.shatter(point,radius);
        this.drops=this.drops.filter(drop=>{
            if(!drop.frozen||drop.pos.distanceToSquared(point)>(drop.radius+radius)**2)return true;
            this.splash(drop.pos,drop.radius,true);
            drop.mesh.removeFromParent();
            return false;
        });
    }

    melt(point,radius,duration) {
        this.forms.melt(point,radius,duration);
        for(const drop of this.drops){
            if(drop.frozen&&!drop.melt&&drop.pos.distanceToSquared(point)<(drop.radius+radius)**2){
                drop.melt={left:duration,duration,radius:drop.radius};
            }
        }
    }

    iceBlocks(fromX,fromZ,x,y,z) {
        for(const {pos,radius} of this.iceBodies()){
            if(y>pos.y+radius-.36||y+1.3<pos.y-radius)continue;
            const d=(pos.x-x)**2+(pos.z-z)**2;
            if(d<(radius+.22)**2&&d<(pos.x-fromX)**2+(pos.z-fromZ)**2)return true;
        }
        return false;
    }
}
