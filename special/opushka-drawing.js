import * as THREE from 'three';

const MAX_SEGMENTS=600, CAST_TIME=12, FADE_TIME=10, JOIN=.58, MIN_STEP=.025;
const up=new THREE.Vector3(0,1,0);

export class OpushkaDrawing {
    constructor(scene, wandTip, network) {
        this.wandTip=wandTip;
        this.network=network;
        this.segments=[];
        this.peers=new Map();
        this.pending=[];
        this.mesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(.014,.014,1,5),
            new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),MAX_SEGMENTS);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.count=0;
        this.mesh.frustumCulled=false;
        scene.add(this.mesh);
        this.transform=new THREE.Object3D();
        this.paint=new THREE.Color();
        this.last=null;
        this.remaining=0;
        this.elapsed=0;
    }

    start(color) {
        this.stop();
        this.color=new THREE.Color(color??0xffffff).lerp(new THREE.Color(0xffffff),.3);
        this.remaining=CAST_TIME;
    }

    stop() {
        if(this.last)this.pending.push(null);
        this.flush();
        this.last=null;
        this.remaining=0;
    }

    flush() {
        if(this.pending.length)this.network()?.send({t:'opdraw',color:this.color.getHex(),points:this.pending},true);
        this.pending=[];
    }

    segment(from,to,color) {
        const t=this.transform,heading=t.scale.copy(to).sub(from);
        const distance=heading.length();
        if(distance<MIN_STEP||distance>JOIN)return;
        t.quaternion.setFromUnitVectors(up,heading.divideScalar(distance));
        t.scale.set(1,distance,1);
        t.position.copy(from).lerp(to,.5);
        t.updateMatrix();
        this.segments.push({matrix:t.matrix.clone(),color:color.clone(),left:FADE_TIME});
        if(this.segments.length>MAX_SEGMENTS)this.segments.shift();
        this.changed=true;
    }

    receive(id,color,points,position) {
        if(!position||!Array.isArray(points)||points.length>24)return;
        const tint=new THREE.Color(Number(color)&0xffffff);
        const peer=this.peers.get(id)||{last:null,age:0};
        peer.age=0;
        for(const entry of points){
            if(!Array.isArray(entry)||entry.length!==3||!entry.every(Number.isFinite)){peer.last=null;continue;}
            const next=new THREE.Vector3(...entry);
            if(next.distanceToSquared(position)>5**2){peer.last=null;continue;}
            if(peer.last)this.segment(peer.last,next,tint);
            peer.last=next;
        }
        this.peers.set(id,peer);
    }

    update(dt) {
        if(this.remaining>0){
            this.remaining-=dt;
            const point=this.wandTip();
            if(!point||this.remaining<=0)this.stop();
            else if(!this.last||point.distanceToSquared(this.last)>=MIN_STEP**2){
                const joined=this.last&&point.distanceToSquared(this.last)<JOIN**2;
                if(joined)this.segment(this.last,point,this.color);
                else this.pending.push(null);
                this.last=point;
                this.pending.push(point.toArray().map(v=>Math.round(v*1000)/1000));
            }
            this.elapsed+=dt;
            if(this.elapsed>=.12||this.pending.length>=16){this.flush();this.elapsed=0;}
        }
        for(const [id,peer] of this.peers)if((peer.age+=dt)>1)this.peers.delete(id);
        if(!this.segments.length&&this.mesh.count===0)return;
        const previous=this.segments.length;
        this.segments=this.segments.filter(stroke=>(stroke.left-=dt)>0);
        const refresh=this.changed||this.segments.length!==previous;
        this.mesh.count=this.segments.length;
        this.segments.forEach(({matrix,color,left},i)=>{
            if(refresh)this.mesh.setMatrixAt(i,matrix);
            this.mesh.setColorAt(i,this.paint.copy(color).multiplyScalar(1.8*left/FADE_TIME));
        });
        if(this.mesh.count){
            if(refresh)this.mesh.instanceMatrix.needsUpdate=true;
            this.mesh.instanceColor.needsUpdate=true;
        }
        this.changed=false;
    }
}
