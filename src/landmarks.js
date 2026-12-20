import * as T from 'three'
import { random } from './materials.js'
import { waterfallSpray } from './spray.js'
import {tunnelSpan} from './tunnel.js'
const V=T.Vector3
export function createLandmarks(scene,road,mat,ground,river){
  const root=new T.Group(),owned=[]
  scene.add(root)
  function mesh(g,m){const o=new T.Mesh(g,m);o.receiveShadow=true;root.add(o);owned.push(g);return o}
  function grid(rows,cols,fn,material){
    const p=[],uv=[],idx=[],colors=[]
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const [v,u,w,c=1]=fn(i/rows,j/cols)
      p.push(v.x,v.y,v.z);uv.push(u,w);colors.push(c,c,c)
      if(i&&j){const k=i*(cols+1)+j;idx.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1)}
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx);g.computeVertexNormals()
    return mesh(g,material)
  }
  const line=new T.CatmullRomCurve3(river.map(p=>new V(p.x,p.y,p.z)))
  const water=mat.water.clone()
  water.uniforms.t=mat.water.uniforms.t
  water.uniforms.riverUV.value=1
  grid(Math.max(32,river.length*2),4,(u,v)=>{
    const p=line.getPoint(u),f=line.getTangent(u),r=new V(-f.z,0,f.x).normalize()
    p.addScaledVector(r,(v-.5)*(27+3*Math.sin(u*39)))
    return [p,u,v]
  },water)

  const falls=[105,1150,2200].filter(s=>s<road.length-100)
  const sprays=[]
  const smooth=T.MathUtils.smoothstep
  for(const site of falls){
    // Build a rock escarpment underneath the water, rising steeply at its foot.
    function cliff(u,v){
      const d=19+u*37,s=site+(v-.5)*32+Math.sin(u*7)*1.1
      const p=road.at(s,d)
      const edge=Math.pow(Math.max(0,Math.sin(v*Math.PI)),.55)
      const rise=18*smooth(u,0,.23)*(1-smooth(u,.61,1))*edge
      const crag=(Math.sin(v*37+u*11)+Math.sin(v*71-u*15))*.48*edge
      p.y=ground(p.x,p.z)+rise+crag+.08
      return p
    }
    grid(44,32,(u,v)=>[cliff(u,v),v*4,u*5,.86+.08*Math.sin(v*31+u*12)],mat.cliffs)
    for(let ribbon=0;ribbon<3;ribbon++){
      grid(56,8,(u,v)=>{
        const across=.5+(ribbon-1)*.087+(v-.5)*(.083+.025*(1-u))
        const p=cliff(u*.78,across)
        p.y+=.24
        return [p,v,u]
      },mat.falls)
    }
    grid(12,16,(u,v)=>{
      const s=site+(u-.5)*13,d=19+(v-.5)*9,p=road.at(s,d)
      p.y=ground(p.x,p.z)+.35
      return [p,u,v]
    },water)
    const base=road.at(site,19)
    base.y=ground(base.x,base.z)+.65
    sprays.push(waterfallSpray(root,base,site))
  }
  const mistMat=mat.mist||new T.MeshBasicMaterial({color:0xe4faff,transparent:true,opacity:.12,depthWrite:false,side:T.DoubleSide})
  const mistGeo=new T.PlaneGeometry(1,1),rnd=random(452)
  for(let i=0;i<65;i++){
    if(!falls.length)break
    const p=road.at(falls[i%falls.length]+(rnd()-.5)*13,19+rnd()*5)
    p.y=ground(p.x,p.z)+.7+rnd()*1.8
    const o=mesh(mistGeo.clone(),mistMat)
    o.position.copy(p);o.scale.set(1+rnd()*2,1+rnd()*1.5,1);o.rotation.y=rnd()*Math.PI
  }
  mistGeo.dispose()

  // A short road tunnel with a rock shell and an open, arched interior.
  const tunnel=tunnelSpan(road),start=tunnel.start,length=tunnel.end-start
  function arch(s,t,outer=false){
    const {p,r}=road.frame(s),a=t*Math.PI
    const d=Math.cos(a)*(outer?27:tunnel.width)
    p.addScaledVector(r,d)
    if(outer){
      const g=ground(p.x,p.z)
      p.y=Math.max(g-.8,p.y+Math.sin(a)*19-1)
    }else p.y+=Math.sin(a)*tunnel.height-.18
    return p
  }
  grid(32,24,(u,v)=>[arch(start+u*length,v),u*length/7,v*3,.54],mat.cliffs)
  grid(32,24,(u,v)=>[arch(start+u*length,v,true),u*length/9,v*5,.87],mat.field)
  for(const s of [start,start+length]){
    grid(1,24,(u,v)=>{
      const p=arch(s,v).lerp(arch(s,v,true),u)
      return [p,v*5,u,.81]
    },mat.cliffs)
  }
  const lamp=new T.MeshBasicMaterial({color:0xffd990})
  for(let s=start+4;s<start+length;s+=9){
    const p=road.at(s);p.y+=6.98
    const o=mesh(new T.BoxGeometry(.18,.10,1.4),lamp)
    o.position.copy(p)
  }
  // A recessed rock shelter beside the road, with an irregular mouth.
  const caveS=Math.min(385,road.length*.13),caveD=29
  const caveBase=road.at(caveS,caveD)
  caveBase.y=ground(caveBase.x,caveBase.z)
  function cavePoint(u,v,outer=false){
    const a=v*Math.PI,{f,r}=road.frame(caveS)
    const width=outer?6.7:3.1,height=outer?7.3:4.1
    const p=caveBase.clone().addScaledVector(f,Math.cos(a)*width)
      .addScaledVector(r,u*(outer?4:5))
    p.y+=Math.sin(a)*height*(1+.08*Math.sin(v*19))-.3
    return p
  }
  grid(8,18,(u,v)=>[cavePoint(u,v),v*3,u*2,.35],mat.cliffs)
  grid(8,18,(u,v)=>[cavePoint(u,v,true),v*3,u*2,.84],mat.cliffs)
  grid(1,18,(u,v)=>[cavePoint(0,v).lerp(cavePoint(0,v,true),u),v*3,u,.9],mat.cliffs)
  const dark=new T.MeshStandardMaterial({color:0x141713,side:T.DoubleSide})
  grid(1,18,(u,v)=>{
    const p=cavePoint(1,v).lerp(caveBase.clone().addScaledVector(road.frame(caveS).r,5),u)
    return [p,v,u]
  },dark)

  // A footbridge across the river gives riders a place to stop and look.
  const at=Math.min(420,road.length*.2),mid=line.getPoint(Math.min(.99,at/road.length))
  const tangent=road.frame(at).r,wood=new T.MeshStandardMaterial({color:0x795640,roughness:.9})
  const cable=new T.MeshStandardMaterial({color:0x53565a,metalness:.55,roughness:.5})
  function beam(a,b,r,m){
    const delta=b.clone().sub(a),o=mesh(new T.CylinderGeometry(r,r,delta.length(),6),m)
    o.position.copy(a).lerp(b,.5);o.quaternion.setFromUnitVectors(new V(0,1,0),delta.normalize())
  }
  const across=32
  function bridge(t,side=0,up=0){
    const p=mid.clone().addScaledVector(tangent,(t-.5)*across*2)
    p.x+=-tangent.z*side;p.z+=tangent.x*side
    p.y+=3+3*Math.sin(Math.PI*t)+up
    return p
  }
  for(let i=0;i<=32;i++){
    const t=i/32,p=bridge(t),o=mesh(new T.BoxGeometry(1.8,.13,1.65),wood)
    o.position.copy(p);o.rotation.y=Math.atan2(tangent.x,tangent.z)+Math.PI/2
    if(i%4===0)for(const side of [-.85,.85])beam(bridge(t,side),bridge(t,side,1.1),.035,cable)
    if(i<32)for(const side of [-.85,.85])beam(bridge(t,side,1.1),bridge((i+1)/32,side,1.1),.028,cable)
  }
  return {falls,update(t){sprays.forEach(s=>s.update(t))},dispose(){
    sprays.forEach(s=>s.dispose())
    root.removeFromParent()
    owned.forEach(g=>g.dispose());water.dispose();lamp.dispose();wood.dispose();cable.dispose();dark.dispose()
  }}
}
