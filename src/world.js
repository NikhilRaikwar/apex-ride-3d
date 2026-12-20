import * as T from 'three'
import { createBike } from './bike.js'
import { createLand,forestClock } from './land.js'
import { makeMaterials,paint,random } from './materials.js'
import { createPeaks } from './peaks.js'
import { createSigns } from './signs.js'
import { createLife } from './life.js'
import { createTraffic } from './traffic.js'
import { Road } from './road.js'
import { prepareManali,elevation,terrainQuality } from './real-terrain.js'
import { createWeather } from './weather.js'
import {crashPose} from './crash.js'
const V=T.Vector3, yUp=new V(0,1,0)
const {damp,clamp}=T.MathUtils
const floor=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)

// Find ground clearance in the bike's road-aligned coordinate system.
function lowestPoint(node,parent,skip){
  if(node===skip||!node.visible)return Infinity
  node.updateMatrix()
  const matrix=new T.Matrix4().multiplyMatrices(parent,node.matrix)
  let low=Infinity
  if(node.isMesh){
    const geometry=node.geometry
    if(!geometry.boundingBox)geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox,e=matrix.elements
    low=e[13]+e[1]*(e[1]>=0?min.x:max.x)+e[5]*(e[5]>=0?min.y:max.y)+e[9]*(e[9]>=0?min.z:max.z)
  }
  for(const child of node.children)low=Math.min(low,lowestPoint(child,matrix,skip))
  return low
}

function openSky(){
  const rng=random(721)
  const sky=paint(1024,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    for(const [p,col] of [[0,'#397cb8'],[.3,'#75b4e0'],[.48,'#c1dce8'],[.52,'#d2e1dd'],[.72,'#9bada0'],[1,'#657a64']])g.addColorStop(p,col)
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let i=0;i<95;i++){
      const x=rng()*w,y=45+rng()*175,rx=8+rng()*36,ry=2+rng()*6
      for(const shift of [-w,0,w]){
        c.save();c.translate(x+shift,y);c.scale(rx,ry)
        const cloud=c.createRadialGradient(0,0,0,0,0,1)
        cloud.addColorStop(0,'rgba(255,255,255,.18)');cloud.addColorStop(1,'rgba(255,255,255,0)')
        c.fillStyle=cloud;c.fillRect(-1,-1,2,2);c.restore()
      }
    }
  })
  sky.mapping=T.EquirectangularReflectionMapping
  return sky
}

function actor(mat,color,name){
  const root=new T.Group()
  const bike=createBike(color)
  const shadow=new T.Mesh(floor,mat.shadow)
  shadow.scale.set(1.25,1,2.82)
  shadow.position.y=.022
  root.add(bike,shadow)
  const tag=document.createElement('div')
  tag.className='tag';tag.textContent=name
  tag.style.setProperty('--paint',color)
  document.querySelector('#labels').append(tag)
  return {root,bike,color,tag,dispose(){
    tag.remove();root.removeFromParent()
    bike.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})
  }}
}

export class World {
  constructor(canvas){
    const mobile=matchMedia('(pointer:coarse)').matches
    const r=this.renderer=new T.WebGLRenderer({canvas,antialias:!mobile,powerPreference:'high-performance'})
    r.toneMapping=T.ACESFilmicToneMapping
    r.toneMappingExposure=1.08
    r.shadowMap.enabled=true
    r.shadowMap.type=T.PCFShadowMap
    this.scene=new T.Scene()
    this.scene.fog=new T.FogExp2(0xb5cede,.0044)
    this.cam=new T.PerspectiveCamera(56,1,.065,8000)
    this.actors=new Map()
    this.sun=new T.DirectionalLight(0xffedd1,2.45)
    this.sunDir=new V(-.7,1,-.36).normalize()
    const shadow=this.sun.shadow
    this.sun.castShadow=true
    Object.assign(shadow.camera,{near:1,far:160,left:-24,right:24,bottom:-24,top:24})
    shadow.camera.updateProjectionMatrix()
    shadow.mapSize.set(1024,1024);shadow.normalBias=.036;shadow.bias=-.00019
    this.scene.add(this.sun,this.sun.target,new T.HemisphereLight(0xe1f4ff,0xa39d91,1.88))
    this.cameraId=0
    this.yaw=0
    this.time=0
    this.viewIsMenu=null
    this.quality=mobile?'low':'high'
    terrainQuality.value=mobile?0:1
    this.renderer.shadowMap.enabled=this.quality==='high'
    this.resize()
    window.addEventListener('resize',()=>this.resize())
  }
  resize(){
    const w=innerWidth,h=innerHeight
    const scale=this.quality==='high'?Math.min(window.devicePixelRatio,1.5,1824/Math.max(w,h)):Math.min(window.devicePixelRatio,1,1050/Math.max(w,h))
    this.renderer.setPixelRatio(scale)
    this.renderer.setSize(w,h,false)
    this.cam.aspect=w/h
    this.cam.updateProjectionMatrix()
    this.viewIsMenu=null
  }
  setQuality(level){
    this.quality=level
    terrainQuality.value=level==='high'?1:0
    this.renderer.shadowMap.enabled=level==='high'
    this.resize()
  }
  async init(route){
    const mat=this.mat=await makeMaterials(this.renderer,forestClock)
    this.weather=createWeather(this.scene,this.sun,mat)
    this.scene.background=mat.sky
    // Lighting is prefiltered at a lower resolution than the visible sky.
    const lighting=paint(512,256,c=>c.drawImage(mat.sky.image,0,0,512,256))
    lighting.mapping=T.EquirectangularReflectionMapping
    this.scene.environment=lighting
    this.scene.backgroundIntensity=1.12
    this.scene.environmentIntensity=.61
    this.setRoute(route)
  }
  setRoute(route){
    if(this.routeInput && JSON.stringify(route.points)===JSON.stringify(this.routeInput.points))return
    this.routeInput=route
    this.land?.dispose();this.life?.dispose()
    if(route.terrain==='plains'||route.id==='manali'){
      this.openSky??=openSky()
      this.scene.background=this.openSky
    }else this.scene.background=this.mat.sky
    this.traffic?.dispose();this.traffic=null
    if(this.signs){
      this.signs.removeFromParent()
      this.signs.userData.dispose?.()
    }
    if(this.peaks){
      this.peaks.removeFromParent()
      if(this.peaks.userData.dispose)this.peaks.userData.dispose()
      else this.peaks.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})
    }
    this.scene.fog.density=route.id==='manali'?.00012:.0044
    this.fogBase=this.scene.fog.density
    const road=this.road=new Road(prepareManali(route))
    this.land=createLand(this.scene,road,this.mat)
    this.signs=createSigns(road,this.mat)
    this.life=createLife(this.scene,road,this.land.point)
    this.peaks=route.id==='manali'?new T.Group():createPeaks(this.mat,road,this.sunDir)
    this.scene.add(this.peaks,this.signs)
    this.lastCamera=null
  }
  roadTraffic(s,seconds){
    if(seconds===null){
      this.traffic?.dispose();this.traffic=null
      return []
    }
    this.traffic??=createTraffic(this.scene,this.road)
    return this.traffic.update(s,seconds)
  }
  draw(bikes,menu,dt,brake,lookBack,hide){
    this.time+=dt
    const p=bikes[0],road=this.road,cam=this.cam
    const s=p.s,dir=p.dir||1
    this.land.update(s,this.time,this.quality==='low')
    this.life.update(s,this.time,dt)
    this.signs.userData.update?.(s,this.time)
    const {p:center,f,r}=road.frame(s)
    const up=r.clone().cross(f).normalize()
    const origin=center.addScaledVector(r,p.d)
    this.sun.target.position.copy(origin).addScaledVector(f,10*dir)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir,80)
    const speed=Math.abs(p.speed)
    const mode=menu?-1:p.fall>0?5:lookBack?3:this.cameraId
    const vertical=cam.aspect<.95
    const focus=origin.clone()
    let fov=55
    const pos=origin.clone()
    if(mode===-1){
      const a=this.time*.17
      const wide=vertical?Math.max(1.22,Math.min(1.72,.68/cam.aspect)):1
      const side=road.route.id==='big-sur'?-1:1
      pos.addScaledVector(r,side*wide*(2.46+.42*Math.sin(a))).addScaledVector(f,-2.24*wide)
      pos.y+=.74+.085*Math.cos(a)
      focus.y+=.94
      fov=vertical?58:43
      if(vertical && innerHeight<710)fov+=7
    }else if(mode===4){
      pos.addScaledVector(f,-dir*13).addScaledVector(r,dir*8)
      pos.y+=7
      const falls=this.land.falls||[]
      const near=falls.slice().sort((a,b)=>Math.abs(a-s)-Math.abs(b-s))[0]
      if(near!=null&&Math.abs(near-s)<160){
        focus.copy(road.at(near,48));focus.y+=8
      }else{
        focus.copy(road.at(s+dir*18));focus.y+=2
      }
      fov=58
    }else if(mode===5){
      const side=p.fallSide||1
      pos.addScaledVector(f,-dir*5.5).addScaledVector(r,side*2.6)
      pos.y+=2.55
      focus.addScaledVector(f,-dir*.45);focus.y+=.68
      fov=60
    }else if(mode===1){
      pos.addScaledVector(f,.045*dir).addScaledVector(up,1.348).addScaledVector(r,dir*Math.sin(p.lean)*1.1)
      focus.copy(road.at(s+dir*13,p.d))
      focus.y+=.03
      fov=77+speed*.13
    }else{
      const back=mode===3?-1:1
      const nearby=bikes.slice(1).some(q=>Math.abs(q.s-s)<10&&Math.abs(q.d-p.d)>1.2)
      const baseDist=mode===2?8.8:vertical?6.25:4.84
      this.extraDistance=damp(this.extraDistance||0,nearby&&mode!==3?(vertical?4.6:2.8):0,4,dt)
      const dist=baseDist+this.extraDistance
      const theta=this.yaw
      pos.addScaledVector(f,-back*dist*dir*Math.cos(theta)).addScaledVector(r,dist*Math.sin(theta))
      pos.y+=mode===2?3.66:2.0+.18*(speed/50)
      if(brake && speed>3)pos.y+=.06
      const ahead=road.at(s+dir*back*(mode===2?9:5.4),p.d)
      focus.lerp(ahead,Math.max(0,Math.cos(theta)))
      focus.y+=mode===2?.6:1.01
      fov=(vertical?(nearby?75:67):56)+speed*.145
    }
    if(!menu){
      if(p.bump)pos.y+=.065*Math.sin(this.time*64)*p.bump
      // Short suspension movement over road texture and rough shoulders.
      const vibration=Math.min(1,speed/32)*(p.gravel?.036:.006)
      pos.y+=vibration*(Math.sin(s*2.1)+.48*Math.sin(s*3.45))
    }
    if(this.lastCamera!==mode||this.lastDir!==dir){cam.fov=fov;this.lastCamera=mode;this.lastDir=dir}
    cam.fov=damp(cam.fov,fov,6,dt)
    cam.position.copy(pos)
    cam.up.copy(yUp)
    cam.lookAt(focus)
    if(!menu)cam.rotateZ(p.lean*(mode===1?.3:.073))
    if(this.viewIsMenu!==menu){
      if(menu)cam.setViewOffset(innerWidth,innerHeight,vertical?0:-innerWidth*.164,vertical?innerHeight*(innerHeight<=660?.205:.155):innerHeight*.034,innerWidth,innerHeight)
      else cam.clearViewOffset()
      this.viewIsMenu=menu
    }
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.weather.update(cam,origin,f.clone().multiplyScalar(dir),
      road.route.id==='manali'?elevation(0,0)+origin.y:1800+origin.y,this.fogBase,this.renderer,this.weatherPreset,road)
    this.peaks.userData.update?.(cam.position)
    const active=new Set()
    const tags=[]
    for(const q of bikes){
      active.add(q.id)
      let a=this.actors.get(q.id)
      if(!a||a.color!==q.color){
        a?.dispose()
        a=actor(this.mat,q.color,q.name);this.scene.add(a.root)
        this.actors.set(q.id,a)
      }
      const local=q===p
      a.root.visible=local||Math.abs(q.s-s)<180
      if(local)a.bike.getObjectByName('body').visible=mode!==1
      a.tag.hidden=true
      if(!a.root.visible)continue
      const {p:loc,f:fw,r:right}=road.frame(q.s)
      const face=q.dir??(q.speed<0?-1:1)
      a.root.position.copy(loc).addScaledVector(right,q.d)
      a.root.up.copy(right.cross(fw).normalize())
      a.root.lookAt(a.root.position.clone().addScaledVector(fw,-face))
      const pose=q.fall>0?crashPose(q.fall,q.crashSpeed||12,(q.fallSide||1)*face):null
      a.bike.position.set(0,0,0)
      a.bike.rotation.set(pose?.bikePitch||0,-clamp((q.side||0)*face*.023,-.17,.17),
        pose?pose.bikeRoll:-q.lean,'YXZ')
      const kick=q.kickCooldown>.85?Math.sin((1.2-q.kickCooldown)/.35*Math.PI):0
      const body=a.bike.getObjectByName('body')
      body.position.set(0,.91,.324);body.rotation.set(0,0,0)
      a.bike.userData.update(Math.abs(q.speed),-q.lean,local&&brake,dt,kick,q.kickSide||1)
      if(pose){
        const ground=lowestPoint(a.bike,new T.Matrix4(),body)
        if(ground<.015)a.bike.position.y+=.015-ground
        const inverse=a.bike.quaternion.clone().invert()
        body.position.set(pose.riderX,pose.riderY,pose.riderZ).sub(a.bike.position).applyQuaternion(inverse)
        const orientation=new T.Quaternion().setFromEuler(new T.Euler(pose.riderPitch,0,pose.riderRoll,'YXZ'))
        body.quaternion.copy(inverse).multiply(orientation)
        a.bike.updateMatrix()
        const riderGround=lowestPoint(body,a.bike.matrix)
        if(riderGround<.015)body.position.add(new T.Vector3(0,.015-riderGround,0).applyQuaternion(inverse))
      }else if(q.kickCooldown>.85)body.rotation.z=-.16
      if(!local&&!hide){
        const marker=a.root.position.clone()
        marker.y+=2.09
        const distance=marker.distanceTo(cam.position)
        const cameraPoint=marker.clone().applyMatrix4(cam.matrixWorldInverse)
        marker.project(cam)
        const onScreen=cameraPoint.z<0&&marker.z<1&&marker.z>0&&Math.abs(marker.x)<.94&&Math.abs(marker.y)<.93
        if(distance<85&&(onScreen||distance<35)){
          const side=cameraPoint.x<0?-1:1
          const x=onScreen?(marker.x*.5+.5)*innerWidth:side<0?48:innerWidth-48
          let y=onScreen?(.5-marker.y*.5)*innerHeight:innerHeight*.46
          a.tag.textContent=onScreen?q.name:(side<0?'‹ ':'')+q.name+(side>0?' ›':'')
          a.tag.classList.toggle('offscreen',!onScreen)
          const width=21+q.name.length*7
          for(const other of tags.slice().sort((a,b)=>b.y-a.y)){
            if(Math.abs(other.x-x)<(width+other.width)*.5 && Math.abs(other.y-y)<25)y=other.y-25
          }
          tags.push({x,y,width})
          a.tag.hidden=false
          a.tag.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-100%)'
        }
      }
    }
    for(const [id,a] of this.actors)if(!active.has(id)){a.dispose();this.actors.delete(id)}
    this.renderer.render(this.scene,cam)
    if(this.capture){
      this.capture=false
      this.renderer.domElement.toBlob(blob=>{
        if(!blob)return
        const url=URL.createObjectURL(blob),a=document.createElement('a')
        a.href=url;a.download='Apex-Ride-scenic-'+Date.now()+'.png';a.click()
        setTimeout(()=>URL.revokeObjectURL(url),10000)
      },'image/png')
    }
  }
}
