import * as T from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {random,paint} from './materials.js'
import {createRealTerrain} from './real-terrain.js'
import {createFir,windMaterial,needleTexture} from './forest.js'
import {waterfallSpray} from './spray.js'
const {sin,max,min,abs,pow,floor} = Math
const {clamp,lerp,smoothstep} = T.MathUtils
const V=T.Vector3
const BLOCK=128
const box=new T.BoxGeometry(), plane=new T.PlaneGeometry(1,1)
const pineGeo=new T.PlaneGeometry(1,1)
// Layered, irregular boughs give nearby conifers a silhouette from every angle.
function conifer(){
  const pos=[],colors=[],idx=[],rnd=random(711)
  const dark=new T.Color(0x315638),light=new T.Color(0x76915a)
  const sides=16
  for(let tier=0;tier<7;tier++){
    const y=-.5+tier*.117,rad=.49*(1-tier/8.1),base=pos.length/3
    for(let ring=0;ring<3;ring++)for(let j=0;j<sides;j++){
      const a=j/sides*Math.PI*2+tier*1.8
      const tip=j%2===0
      const r=ring===0?rad*(tip?.91+rnd()*.15:.59+rnd()*.15):
        ring===1?rad*.56:rad*.025
      const h=ring===0?y+(tip?-.028:.019)+rnd()*.023:
        ring===1?y+.09:y+.245
      pos.push(Math.cos(a)*r,h,Math.sin(a)*r)
      const col=dark.clone().lerp(light,ring===0?.18+rnd()*.28:.38+rnd()*.33)
      colors.push(col.r,col.g,col.b)
      if(ring>0){
        const k=base+ring*sides+j,n=base+ring*sides+(j+1)%sides
        idx.push(k-sides,n-sides,k,n-sides,n,k)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(idx);g.computeVertexNormals()
  return g
}
const pineCore=conifer().scale(.52,1,.52)
const pineSolid=mergeGeometries([createFir(),pineCore])
pineCore.dispose()
const pineSolidMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
export const forestClock={value:0}
let needles
const boulder=new T.DodecahedronGeometry(1,0)
const leafParts=[]
for(let i=0;i<9;i++){
  const a=i*2.4,r=i===0?0:.31
  const part=new T.IcosahedronGeometry(1,1)
  part.scale(.28,.32,.28)
  part.translate(Math.cos(a)*r,i===0?.24:Math.sin(i*4)*.13,Math.sin(a)*r)
  leafParts.push(part)
}
const broadleaf=mergeGeometries(leafParts)
const leafMat=new T.MeshLambertMaterial({color:0xffffff})
const p=boulder.attributes.position
for(let i=0;i<p.count;i++){
  const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
  const w=1+.19*sin(x*20+y*24+z*13)
  p.setXYZ(i,x*w+.22*y,y*w,z*w)
}
boulder.computeVertexNormals()
const rockRadius=Math.sqrt(Array.from({length:p.count},(_,i)=>
  p.getX(i)**2+p.getY(i)**2+p.getZ(i)**2).reduce((a,b)=>max(a,b),0))

// Road.frame interpolates the centre line as a polyline. A disc at each
// endpoint of a segment of length <= 1.5 covers the full 6.4 m corridor at
// radius hypot(6.4, .75). Include a small margin for Float32 world positions.
const RADIUS=6.48, CELL=16
const key=(i,j)=>i*100000+j
export function corridor(road){
  const cells=new Map()
  function add({x,z}){
    const k=key(floor(x/CELL),floor(z/CELL))
    let bucket=cells.get(k)
    if(!bucket)cells.set(k,bucket=[])
    bucket.push(x,z)
  }
  for(let i=0;i<road.samples.length;i++){
    const a=road.samples[i]
    add(a)
    if(!i)continue
    const b=road.samples[i-1]
    const steps=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/1.5)
    for(let n=1;n<steps;n++)add({x:lerp(a.x,b.x,n/steps),z:lerp(a.z,b.z,n/steps)})
  }
  // The road mesh has a short runout at each end for the chase camera.
  for(let i=1;i<=18;i++){
    add(road.at(-i))
    add(road.at(road.length+i))
  }
  function near(v,extent=0){
    const r=RADIUS+extent, rr=r*r
    const x=v.x,z=v.z
    for(let i=floor((x-r)/CELL);i<=floor((x+r)/CELL);i++){
      for(let j=floor((z-r)/CELL);j<=floor((z+r)/CELL);j++){
        const bucket=cells.get(key(i,j))
        if(!bucket)continue
        for(let k=0;k<bucket.length;k+=2){
          const dx=bucket[k]-x,dz=bucket[k+1]-z
          if(dx*dx+dz*dz<rr)return true
        }
      }
    }
    return false
  }
  // Test in XZ, independently of grade. Checking only vertices (or the
  // centroid) misses the very long triangles on the inside of switchbacks.
  function intersects(ax,az,bx,bz,cx,cz,r){
    const loX=min(ax,bx,cx)-r,hiX=max(ax,bx,cx)+r
    const loZ=min(az,bz,cz)-r,hiZ=max(az,bz,cz)+r
    const rr=r*r
    for(let i=floor(loX/CELL);i<=floor(hiX/CELL);i++){
      for(let j=floor(loZ/CELL);j<=floor(hiZ/CELL);j++){
        const bucket=cells.get(key(i,j))
        if(!bucket)continue
        for(let k=0;k<bucket.length;k+=2){
          const x=bucket[k],z=bucket[k+1]
          if(x<loX||x>hiX||z<loZ||z>hiZ)continue
          const ab=(bx-ax)*(z-az)-(bz-az)*(x-ax)
          const bc=(cx-bx)*(z-bz)-(cz-bz)*(x-bx)
          const ca=(ax-cx)*(z-cz)-(az-cz)*(x-cx)
          if((ab>0&&bc>0&&ca>0)||(ab<0&&bc<0&&ca<0))return true
          if(edgeDistanceSq(x,z,ax,az,bx,bz)<rr||
             edgeDistanceSq(x,z,bx,bz,cx,cz)<rr||
             edgeDistanceSq(x,z,cx,cz,ax,az)<rr)return true
        }
      }
    }
    return false
  }
  return {near,intersects}
}

function edgeDistanceSq(x,z,ax,az,bx,bz){
  const dx=bx-ax,dz=bz-az
  const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1)
  const ex=x-ax-t*dx, ez=z-az-t*dz
  return ex*ex+ez*ez
}

function batch(parent,geo,mat,instances,casts=false) {
  if(!instances.length)return
  const mesh=new T.InstancedMesh(geo,mat,instances.length), obj=new T.Object3D()
  instances.forEach(([pos,w,h,d,yaw,color,roll=0],i)=>{
    obj.position.copy(pos)
    obj.scale.set(w,h,d)
    obj.rotation.set(0,yaw,roll,'YXZ')
    obj.updateMatrix()
    mesh.setMatrixAt(i,obj.matrix)
    if(color!=null)mesh.setColorAt(i,new T.Color(color))
  })
  mesh.castShadow=casts
  mesh.receiveShadow=true
  parent.add(mesh)
}
function panel(parent,mat,rows,cols,point,intersects,margin){
  const pos=[],uv=[],index=[],co=[]
  const triangle=(a,b,c,r)=>{
    if(intersects&&intersects(pos[a*3],pos[a*3+2],pos[b*3],pos[b*3+2],pos[c*3],pos[c*3+2],r))return
    index.push(a,b,c)
  }
  for(let i=0;i<=rows;i++){
    for(let j=0;j<=cols;j++){
      const [v,u,w,shade=1]=point(i,j)
      pos.push(v.x,v.y,v.z);uv.push(u,w)
      co.push(shade,shade,shade)
      if(j>0&&i>0){
        const k=i*(cols+1)+j
        const r=margin?margin(j-1):RADIUS
        triangle(k-cols-2,k-cols-1,k,r)
        triangle(k-cols-2,k,k-1,r)
      }
    }
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geom.setAttribute('color',new T.Float32BufferAttribute(co,3))
  geom.setIndex(index);geom.computeVertexNormals()
  const obj=new T.Mesh(geom,mat)
  obj.userData.local=true;obj.receiveShadow=true
  parent.add(obj)
  return obj
}
function setupTerrain(road,real){
  const id=road.route.id
  const plains=road.route.terrain==='plains'
  const coast=id==='big-sur', lake=id==='misaka',forest=id==='shimla'
  const waterSide=coast?1:-1
  const fallsAt=s=>real||coast||lake||plains?Infinity:Math.round((s-46)/560)*560+46
  const {near,intersects}=corridor(road)
  const noise=new SimplexNoise({random:random(2037)})
  const wave=v=>noise.noise(v.x*.046,v.z*.046)+.37*noise.noise(v.x*.157,v.z*.157)
  function height(s,d,v){
    const x=abs(d)-6.6
    if(x<=0)return max(-.18,-.037-(x+1.4)*.09)
    const w=wave(v)
    const rolling=noise.noise(v.x*.008,v.z*.008)
    if(plains)return -.16+min(x/11,1)*(.41*w+1.75*rolling)
    if(d*waterSide>0){
      if(coast||lake)return max(-16,-x*(.58+.16*w))-.15
      const bank=forest?18:32+10*rolling
      if(x<bank)return max(-9,-x*(.74+w*.15))-.13
      const rise=forest?.54:.16+.087*rolling
      return min(34,max(0,x-bank)*rise)+min(2,x/15)*w-8
    }
    const cliff=smoothstep(abs(fallsAt(s)-s),12,68)
    const pitch=.30+.19*rolling+.16*noise.noise(v.x*.003,v.z*.003)
    return min(65,x*pitch+min(x,18)*(1-cliff)*1.29)+min(x,8)*(.32*w)-.16
  }
  const point=(s,d)=>{
    const t=road.at(s,d)
    if(real)t.y=lerp(t.y,real.ground(t.x,t.z),smoothstep(abs(d),5.2,11))
    else t.y+=height(s,d,t)
    return t
  }
  return {coast,lake,forest,plains,real,waterSide,fallsAt,wave,near,point,height,intersects}
}

function makeLandBlock(road,mat,geo,k){
  const g=new T.Group()
  const rnd=random(15791+k*177331)
  const {coast,lake,forest,plains,real,waterSide:ws,height,point,near,intersects,wave}=geo
  const a=k*BLOCK
  const rocks=[],pines=[],solidPines=[],grass=[],stumps=[],leaves=[]
  const fixed=(s,d,y)=>{const v=road.at(s,d);v.y+=y;return v}
  const strip=(lo,hi,material,y=0,step=1,tile=8,cols=1)=>{
    panel(g,material,BLOCK/step,cols,(i,j)=>{
      const s=a+i*step,d=lerp(lo,hi,j/cols)
      const v=fixed(s,d,y)
      return [v,d/tile,s/tile,.97+.03*sin(.86*s)]
    })
  }
  panel(g,mat.asphalt,64,16,(i,j)=>{
    const d=lerp(-5.2,5.2,j/16),s=a+i*2
    const shade=abs(d)>4.9?.73:1-.175*pow(abs(sin(d*1.45)),5)
    return [road.at(s,d),d/6,s/6,shade*(.98+.02*sin(s*.19))]
  })
  if(coast){strip(-.18,-.05,mat.yellow,.014,2);strip(.05,.18,mat.yellow,.014,2)}
  else strip(-.076,.076,mat.dashes,.014,2,9)
  for(let side of [-1,1]){
    const d=4.65*side
    strip(d-.08,d+.08,mat.white,.014,2)
    panel(g,mat.gravel,64,3,(i,j)=>{
      const s=a+2*i,dd=lerp(5.16,real?11:6.8,j/3)*side
      return [point(s,dd),dd/3,s/3,.84]
    })
    const offsets=[6.6,8,10,13,16,20,25,31,38,46,56,68,84,108,138,174,224,284,377,490]
    function hillside(l,h,material){
      const map=offsets.slice(l,h+1)
      const mesh=panel(g,material,32,map.length-1,(i,j)=>{
        const s=a+i*4,dd=map[j]*side
        const v=point(s,dd)
        let light=.86+.095*wave(v)
        if(coast)light*=1.2
        return [v,(dd+height(s,dd,v)*.35)/9,s/9,light]
      },intersects)
    }
    if(!plains&&!real){
      hillside(0,6,mat.field)
      if(side!==ws||(!coast&&!lake))hillside(6,19,mat.field)
    }
    for(let i=0;i<328;i++){
      const s=a+rnd()*BLOCK,dd=side*(5.8+rnd()**2*3.6)
      const t=point(s,dd)
      const m=.11+rnd()*.34
      grass.push([t.add(new V(0,m*.18,0)),m*(1.3+rnd()),m,1,rnd()*Math.PI,coast?0xffd894:0xedefc2,(rnd()-.5)*.45])
    }
    for(let i=0;i<(plains?18:160);i++){
      const s=a+rnd()*BLOCK
      const dd=side*(5.43+rnd()**2*11)
      const t=point(s,dd)
      const size=min(plains?.28:abs(dd)<12?.32:.75,(abs(dd)-5.3)*.24)*(.22+rnd()*.85)
      if(near(t,size*2.7))continue
      rocks.push([t,size*(1+rnd()),size*(.55+rnd()),size,rnd()*6,0xe6e5d7,rnd()*.48])
    }
    if(!plains)for(let i=0;i<100;i++){
      const s=a+rnd()*BLOCK,dd=side*(7.9+rnd()**1.3*38),t=point(s,dd)
      if(real&&((side>0&&[105,385,1150,2200].some(v=>abs(s-v)<18))||(side<0&&s<320)))continue
      if(near(t,2)||t.y<road.at(s).y-2.8||abs(s-geo.fallsAt(s))<9&&abs(dd)<22)continue
      const h=.35+rnd()**2*1.45
      if(real){
        t.y+=h*.42
        const angle=rnd()*Math.PI
        pines.push([t,h*.83,h,1,angle,0x9db48d],[t,h*.83,h,1,angle+1.57,0x9db48d])
        continue
      }
      const col=new T.Color().setHSL(.23+rnd()*.07,.28+rnd()*.21,.19+rnd()*.13)
      leaves.push([t.clone().add(new V(0,h*.37,0)),h*(1.2+rnd()*.5),h,h*1.35,rnd()*6,col])
    }
    if(!plains&&side!==ws){
      for(let i=0;i<48;i++){
        const s=a+rnd()*BLOCK,dd=side*(10.5+rnd()*24),t=point(s,dd)
        if(real&&[105,385,1150,2200].some(v=>abs(s-v)<20))continue
        if(near(t,4)||abs(s-geo.fallsAt(s))<7&&abs(dd)<22)continue
        const h=3.2+rnd()*5.8,w=h*(.38+rnd()*.18),angle=rnd()*6
        const col=new T.Color().setHSL(.19+rnd()*.055,.18+rnd()*.18,.72+rnd()*.24)
        solidPines.push([t.clone().add(new V(0,h*.45,0)),w,h,w,angle,col])
        stumps.push([t.clone().add(new V(0,h*.19,0)),.15,h*.42,.15,angle,0x65503c])
      }
    }
    const pineCount=plains?12:coast?36:forest?235:165
    for(let i=0;i<pineCount;i++){
      const s=a+rnd()*BLOCK
      let x=7.4+rnd()**1.45*133
      if(side===ws&&!plains&&!real){
        if(coast||lake)continue
        if(x<40 && (!forest||x<27)){
          if(i%24||x<8||abs(s)<90)continue
          x=7.9
        }
      }
      const dd=side*x,t=point(s,dd)
      if(real&&((side>0&&[105,385,1150,2200].some(v=>abs(s-v)<20))||(side<0&&s<320&&x<190)))continue
      if(t.y<road.at(s).y-4.8||near(t,plains?4:7.5)||abs(s-geo.fallsAt(s))<18&&x<27)continue
      if(plains){
        const h=3+rnd()*5,angle=rnd()*6
        leaves.push([t.clone().add(new V(0,h*.75,0)),h*.85,h*.65,h*.85,angle,
          new T.Color().setHSL(.20+rnd()*.07,.25+rnd()*.19,.19+rnd()*.12)])
        stumps.push([t.clone().add(new V(0,h*.36,0)),.23,h*.75,.23,angle,0x66503a])
        continue
      }
      const h=(5.4+rnd()*12.4)*(x>19?1:.76)*(side===ws&&!forest?.71:1), w=h*(.36+rnd()*.2)
      const angle=rnd()*Math.PI
      t.y+=h*.44
      const col=new T.Color().setHSL(.13+rnd()*.09,.12+rnd()*.15,.7+rnd()*.29)
      if(x<46){
        solidPines.push([t,w,h,w,angle,col])
      }else{
        pines.push([t,w,h,1,angle,col])
        pines.push([t,w,h,1,angle+1.57,col])
      }
      if(x<66)stumps.push([t.clone().add(new V(0,-h*.42,0)),.18,h*.52,.2,angle,0x5d4532])
    }
  }
  // Near water has a moving normal field. On river courses a far bank
  // intersects it, while the coastal and lake courses open to the horizon.
  if(!plains&&!real)panel(g,mat.water,32,2,(i,j)=>{
    const s=a+4*i
    const d=[8.7,24,coast?860:lake?510:76][j]
    const v=road.at(s,d*ws)
    if(coast)v.y=-8
    else v.y+=lake?-6.6:-4.1
    return [v,s,d]
  },intersects)
  if(!coast&&!lake&&!plains&&!real){
    for(let i=0;i<14;i++){
      const s=a+rnd()*BLOCK
      const t=fixed(s,ws*(11+rnd()**2*26),-4.4)
      const m=.24+rnd()*.72
      if(!near(t,9))rocks.push([t,m*1.3,m,m,rnd()*6,0x8e9a98])
    }
    const site=geo.fallsAt(a+64)
    if(site>a&&site<=a+BLOCK&&!near(road.at(site,18),2))waterfall(g,road,site,mat,rocks,rnd)
  }
  batch(g,boulder,mat.rock,rocks,true)
  if(mat.fir?.every(Boolean)){
    const trees=[[],[]]
    solidPines.forEach(([p,w,h,d,a],i)=>{
      trees[i%5===0?1:0].push([p,w,h,d,a,0xf0f2e7])
    })
    mat.fir.forEach((parts,i)=>{
      for(const part of parts)batch(g,part.geometry,part.material,trees[i],true)
    })
  }else batch(g,pineSolid,pineSolidMat,solidPines,true)
  batch(g,pineGeo,mat.pine,pines,true)
  batch(g,broadleaf,leafMat,leaves,true)
  batch(g,box,mat.rock,stumps,false)
  batch(g,plane,mat.grass,grass)
  return g
}

// A world-aligned surface stays continuous around bends. Every tile uses the
// same height function at its borders, including where the road doubles back.
function createPlains(scene,road,mat,underlay=false){
  const size=128, divisions=16, tiles=new Map(), samples=[]
  for(let s=0;s<=road.length;s+=6){
    const p=road.at(s)
    samples.push(p)
  }
  samples.push(road.at(road.length))
  const noise=new SimplexNoise({random:random(8181)})
  function tile(tx,tz){
    const x0=tx*size,z0=tz*size
    const nearby=samples.filter(p=>p.x>x0-650&&p.x<x0+size+650&&p.z>z0-650&&p.z<z0+size+650)
    if(!nearby.length)return null
    const pos=[],uv=[],colors=[],idx=[]
    for(let i=0;i<=divisions;i++)for(let j=0;j<=divisions;j++){
      const x=x0+j*size/divisions,z=z0+i*size/divisions
      let d2=Infinity,y=0
      for(const p of nearby){
        const dx=p.x-x,dz=p.z-z,q=dx*dx+dz*dz
        if(q<d2){d2=q;y=p.y}
      }
      const d=Math.sqrt(d2),blend=smoothstep(d,12,100)
      const ripple=noise.noise(x*.014,z*.014)*1.4+noise.noise(x*.004,z*.004)*2.1
      y+=underlay? -1.05-17*smoothstep(d,11,52) : -.85+blend*ripple
      pos.push(x,y,z);uv.push(x/9,z/9)
      const c=.83+.1*noise.noise(x*.017,z*.017)
      if(underlay)colors.push(c,c,c)
      else{
        const u=Math.floor((x*.92+z*.39)/74),v=Math.floor((-x*.39+z*.92)/112)
        const field=random((Math.imul(u,73856093)^Math.imul(v,19349663))>>>0)()
        const tint=field<.32?[1.12,.92,.65]:field<.68?[.78,1.04,.72]:[.97,1.01,.79]
        const mix=smoothstep(d,14,40)
        colors.push(c*lerp(1,tint[0],mix),c*lerp(1,tint[1],mix),c*lerp(1,tint[2],mix))
      }
      if(i&&j){
        const k=i*(divisions+1)+j
        idx.push(k-divisions-2,k-1,k,k-divisions-2,k,k-divisions-1)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx);g.computeVertexNormals()
    const mesh=new T.Mesh(g,mat.field)
    mesh.receiveShadow=true;scene.add(mesh)
    return mesh
  }
  function update(s){
    const p=road.at(s),cx=floor(p.x/size),cz=floor(p.z/size),keep=new Set()
    for(let x=cx-4;x<=cx+4;x++)for(let z=cz-4;z<=cz+4;z++){
      const k=x+','+z;keep.add(k)
      if(!tiles.has(k))tiles.set(k,tile(x,z))
    }
    for(const [k,m] of tiles)if(!keep.has(k)){
      if(m){scene.remove(m);m.geometry.dispose()}
      tiles.delete(k)
    }
  }
  return {update,dispose(){
    for(const m of tiles.values())if(m){scene.remove(m);m.geometry.dispose()}
    tiles.clear()
  }}
}

function waterfall(g,road,s,mat,rocks,rnd){
  const {p,r,f}=road.frame(s)
  const pos=(x,z,y)=>{
    const u=p.clone().addScaledVector(r,x).addScaledVector(f,z)
    u.y=p.y+y;return u
  }
  const mist=[]
  for(let i=0;i<20;i++){
    const y=rnd()*22,z=(i%2?1:-1)*(4.5+rnd()*3)
    const pt=pos(9.8+y*.54+rnd(),z,y)
    rocks.push([pt,.45+rnd()*.9,.7+rnd()*1.5,.6+rnd()*1.1,rnd()*6,0xa2adb1])
  }
  for(let n=0;n<3;n++){
    panel(g,mat.falls,40,10,(i,j)=>{
      const t=i/40, h=t*25.5
      const z=(j/10-.5)*(2.6+1.5*(1-t))+(n-1)*1.85
      const x=7.5+t*6.25+t**5*5.9+.23*sin(23*t+n)+n*.22+(1-j/10)*.65
      return [pos(x,z,h-.53),j/10,t]
    })
  }
  for(let i=0;i<52;i++){
    const m=.45+rnd()*1.8
    mist.push([pos(7.1+rnd()*1.2,rnd()*8-4,rnd()*1.68),m*1.7,m,1,rnd()*3])
  }
  batch(g,plane,mat.mist,mist)
  const base=pos(8,0,.4)
  g.userData.spray=waterfallSpray(g,base,Math.round(s)+500)
}

export function createLand(scene,road,mat){
  needles??=needleTexture()
  windMaterial(pineSolidMat,forestClock,needles)
  windMaterial(mat.pine,forestClock)
  mat.mist??=new T.MeshBasicMaterial({transparent:true,opacity:.29,side:T.DoubleSide,depthWrite:false,map:paint(64,64,c=>{
    const gradient=c.createRadialGradient(32,32,0,32,32,32)
    gradient.addColorStop(0,'#e8ffff');gradient.addColorStop(1,'#e8ffff00')
    c.fillStyle=gradient;c.fillRect(0,0,64,64)
  })})
  const real=road.route.id==='manali'?createRealTerrain(scene,road,mat):null
  const terrain=setupTerrain(road,real)
  if(terrain.plains&&!leafMat.map){
    const rng=random(551)
    leafMat.map=paint(256,256,c=>{
      for(let i=0;i<22000;i++){
        const x=rng()*256,y=rng()*256,n=120+Math.floor(rng()*125)
        c.fillStyle='rgb('+n+','+n+','+n+')'
        c.beginPath();c.ellipse(x,y,1+rng()*2.7,.7+rng()*1.5,rng()*Math.PI,0,Math.PI*2);c.fill()
      }
    })
    leafMat.alphaTest=.38
    leafMat.side=T.DoubleSide
    leafMat.needsUpdate=true
  }
  const plains=real?null:createPlains(scene,road,mat,!terrain.plains)
  mat.water.uniforms.sea.value=terrain.coast?1:0
  const blocks=new Map()
  function drop(k){
    const obj=blocks.get(k);scene.remove(obj)
    obj.userData.spray?.dispose()
    obj.traverse(o=>{if(o.userData.local)o.geometry.dispose();if(o.isInstancedMesh)o.dispose()})
    blocks.delete(k)
  }
  function update(s,time,performanceMode){
    forestClock.value=time
    real?.update(time)
    plains?.update(s)
    mat.water.uniforms.t.value=mat.falls.uniforms.t.value=time
    const middle=floor(s/BLOCK)
    const range=performanceMode?3:4
    for(const k of blocks.keys())if(abs(k-middle)>range+1)drop(k)
    for(let i=-range;i<=range;i++){
      const k=middle+i
      if(!blocks.has(k)){
        const group=makeLandBlock(road,mat,terrain,k)
        blocks.set(k,group);scene.add(group)
      }
      const obj=blocks.get(k)
      obj.userData.spray?.update(time)
      obj.visible=abs(i)<range
      for(const child of obj.children) {
        if(child.material===mat.grass)child.visible=abs(i)<2
        if(child.material===mat.pine||child.material===mat.rock)child.castShadow=abs(i)<2
      }
    }
  }
  return {update,falls:real?.falls,point:terrain.point,dispose(){real?.dispose();plains?.dispose();for(const k of blocks.keys())drop(k)}}
}
