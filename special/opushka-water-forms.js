import * as THREE from 'three';

const MAX_BLOBS=96, MAX_ICE=8;
const V3=THREE.Vector3, matrix=new THREE.Matrix4();
const round=v=>Math.round(v*1000)/1000;

export class OpushkaWaterForms {
    constructor({scene,geometry,liquid,ice,net,trace,splash,remotes}) {
        Object.assign(this,{scene,geometry,liquid,ice,net,trace,splash,remotes});
        this.paintings=new Map();
        this.frozen=[];
    }

    localId() {return this.net()?.localId||'me';}

    batch(ice) {
        const mesh=new THREE.InstancedMesh(this.geometry,ice?this.ice:this.liquid,MAX_BLOBS);
        mesh.count=0;
        mesh.renderOrder=2;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(mesh);
        return mesh;
    }

    refresh(record) {
        const {mesh,blobs}=record;
        mesh.count=blobs.length;
        const scale=record.melt?record.melt.left/record.melt.duration:1;
        blobs.forEach(({p,r},i)=>{
            const radius=r*scale;
            mesh.setMatrixAt(i,matrix.makeScale(radius,radius,radius).setPosition(p));
        });
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.computeBoundingSphere)mesh.computeBoundingSphere();
        else mesh.frustumCulled=false;
    }

    addPoints(id,points) {
        let record=this.paintings.get(id);
        if(!record){
            record={mesh:this.batch(false),blobs:[]};
            this.paintings.set(id,record);
        }
        record.blobs.push(...points.slice(0,MAX_BLOBS-record.blobs.length));
        this.refresh(record);
    }

    paint(s,body,solid) {
        const id=this.localId(), record=this.paintings.get(id), prev=record?.blobs.at(-1);
        const radius=Math.min(.66,Math.max(.27,.18+s.radius*.38));
        const cost=Math.PI * (radius/.60)**3 * 2/3;
        if(s.volume<cost||record?.blobs.length>=MAX_BLOBS)return;
        if(prev&&s.pos.distanceToSquared(prev.p)<(radius*.70)**2)return;
        if(s.pos.distanceToSquared(body.clone().add(new V3(0,.85,0)))<(radius+.45)**2||solid(s.pos))return;
        const point={p:s.pos.clone(),r:radius};
        this.addPoints(id,[point]);
        s.volume=Math.max(0,s.volume-cost);
        this.net()?.send({t:'opwater-form',p:[...point.p.toArray().map(round),round(radius)]},true);
    }

    finish(id,freeze,send=false) {
        const record=this.paintings.get(id);
        if(!record)return;
        this.scene.remove(record.mesh);
        record.mesh.dispose();
        this.paintings.delete(id);
        if(freeze&&record.blobs.length){
            record.mesh=this.batch(true);
            record.speed=0;
            record.rest=false;
            record.time=0;
            const byHeight=record.blobs.slice().sort((a,b)=>a.p.y-a.r-b.p.y+b.r);
            record.supports=byHeight.slice(0,Math.min(5,byHeight.length));
            this.refresh(record);
            this.frozen.push(record);
            if(this.frozen.length>MAX_ICE)this.removeIce(this.frozen.shift());
        }else for(const {p,r} of record.blobs.slice(0,12))this.splash(p,r,false);
        if(send)this.net()?.send({t:'opwater-form',end:freeze?'ice':'water'},true);
    }

    removeIce(record) {
        this.scene.remove(record.mesh);
        record.mesh.dispose();
    }

    shatter(point,radius) {
        this.frozen=this.frozen.filter(record=>{
            const chunk=record.blobs.find(({p,r})=>p.distanceToSquared(point)<(radius+r)**2);
            if(!chunk)return true;
            this.splash(chunk.p,chunk.r,true);
            this.removeIce(record);
            return false;
        });
    }

    melt(point,radius,duration) {
        for(const record of this.frozen){
            if(!record.melt&&record.blobs.some(({p,r})=>p.distanceToSquared(point)<(radius+r)**2)){
                record.melt={left:duration,duration};
            }
        }
    }

    update(dt) {
        for(const id of this.paintings.keys())if(id!==this.localId()&&!this.remotes().has(id))this.finish(id,false);
        for(const record of this.frozen){
            if(record.melt){
                record.melt.left=Math.max(0,record.melt.left-dt);
                if(!record.melt.left){
                    const {p,r}=record.blobs[0];this.splash(p,r,false);continue;
                }
                if(record.rest)this.refresh(record);
            }
            if(record.rest)continue;
            record.time+=dt;
            record.speed+=9.8*dt;
            const distance=record.speed*dt;
            const hits=record.supports.map(({p,r})=>{
                const next=p.clone().setY(p.y-distance);
                return this.trace(p,next,r);
            }).filter(Boolean);
            let descent=distance;
            if(hits.length){
                const hit=hits.reduce((a,b)=>a.t<b.t?a:b);
                descent*=Math.max(0,hit.t-.02);
                record.rest=true;
                this.splash(hit.p,.6,true);
            }
            for(const point of record.blobs)point.p.y-=descent;
            this.refresh(record);
        }
        this.frozen=this.frozen.filter(record=>{
            if((!record.melt||record.melt.left>0)&&(record.rest||record.time<6))return true;
            this.removeIce(record);
            return false;
        });
    }

    *solidBlobs() {
        for(const record of this.frozen)if(record.rest)for(const {p,r} of record.blobs){
            yield {pos:p,radius:r*(record.melt?record.melt.left/record.melt.duration:1)};
        }
    }

    pose() {
        const last=this.paintings.get(this.localId())?.blobs.at(-1)?.p;
        return last||null;
    }
}
