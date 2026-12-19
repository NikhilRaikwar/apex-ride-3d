import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI } = Math
const { smoothstep } = T.MathUtils
const heading = v => Math.atan2(v.x,v.z)

// Rigid weights let shoes, pack, glasses etc. share the same draw as the
// animated limbs. All dimensions are in metres, looking down local +Z.
function hiker(walker) {
  const parts=[], bones=[]
  const ink=0x19212a, dark=0x303541, rubber=0x181916, skin=walker?0xba7955:0x9d603e
  const cloth=walker?0x169898:0xf45412, trim=walker?0x16495b:0x9c230d
  const pack=walker?0x603047:0x27465d, straps=0x373f45, web=0x758078
  function joint(parent,x,y,z) {
    const b=new T.Bone()
    b.position.set(x,y,z)
    if(parent)parent.add(b)
    bones.push(b)
    return b
  }
  const hips=joint(null,0,.89,0), chest=joint(hips,0,.13,0)
  const head=joint(chest,0,.49,.025)
  function attach(bone,color,g){
    g.deleteAttribute('uv')
    const size=g.attributes.position.count
    const colors=new Float32Array(3*size)
    const ids=new Uint16Array(4*size), weights=new Float32Array(4*size)
    const c=new T.Color(color), k=bones.indexOf(bone)
    for(let i=0;i<size;i++){
      c.toArray(colors,i*3)
      ids[i*4]=k;weights[i*4]=1
    }
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4))
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    parts.push(g)
  }
  function shape(bone,color,x,y,z,w,h,d,angle=0,box=false){
    const g=box?new T.BoxGeometry(w,h,d):new T.SphereGeometry(1,10,7).scale(w*.5,h*.5,d*.5)
    attach(bone,color,g.rotateX(angle).translate(x,y,z))
  }
  // Draped clothing, with rolled hems, wrinkles and seams at the joints.
  function fabric(bone,color,x,profile){
    const vertices=[],indices=[],n=14
    for(const [row,[y,rx,rz=rx,offset=0]] of profile.entries()) {
      for(let i=0;i<n;i++){
        const a=2*PI*i/n
        vertices.push(x+rx*sin(a),y,offset+rz*cos(a))
        if(row===0) continue
        const v=(row-1)*n+i,w=(row-1)*n+(i+1)%n
        indices.push(v,w,v+n,w,w+n,v+n)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    attach(bone,color,g)
  }
  // Jacket, belt, hood and zip.
  shape(hips,dark,0,.91,0,.36,.29,.26)
  fabric(chest,cloth,0,[[.97,.164,.134],[.981,.194,.145],[1.02,.184,.138],
    [1.06,.186,.139],[1.08,.197,.151],[1.098,.186,.14],[1.154,.186,.14,.01],
    [1.168,.18,.128,.01],[1.32,.226,.151,.026],[1.4,.237,.122,.033],
    [1.47,.144,.099,.04],[1.488,.02,.02]])
  fabric(chest,straps,0,[[1.009,.195,.151],[1.055,.192,.15]])
  shape(chest,web,0,1.033,.153,.066,.033,.018,0,true)
  shape(chest,ink,0,1.251,.157,.01,.384,.018,.084,true)
  shape(chest,skin,0,1.51,.038,.14,.22,.14)
  shape(chest,trim,0,1.473,-.012,.377,.144,.315,.3)
  shape(chest,cloth,0,1.431,-.10,.36,.19,.24)
  // Top flap, side pockets, shoulder straps and sleeping mat.
  shape(chest,pack,0,1.276,-.211,.343,.57,.229,.07,true)
  shape(chest,pack,0,1.253,-.247,.355,.56,.265,.09)
  shape(chest,pack,0,1.52,-.202,.385,.16,.30)
  shape(chest,ink,0,1.41,-.329,.27,.024,.024,0,true)
  shape(chest,web,0,1.093,-.34,.46,.14,.15)
  shape(chest,web,0,1.355,.183,.237,.022,.015,0,true)
  shape(chest,ink,0,1.355,.191,.04,.033,.01,0,true)
  const limbs=[]
  for(const side of [-1,1]){
    shape(chest,ink,side*.119,1.246,-.331,.027,.37,.014,.06,true)
    shape(chest,pack,side*.171,1.19,-.19,.1,.211,.192)
    shape(chest,straps,side*.121,1.29,.137,.055,.369,.047,.109,true)
    shape(chest,web,side*.121,1.207,.158,.055,.035,.026,.109,true)
    shape(chest,straps,side*.123,1.45,.065,.062,.09,.204,.1)
    const arm=joint(chest,.202*side,.379,0), elbow=joint(arm,0,-.29,0)
    const thigh=joint(hips,.09*side,0,0), shin=joint(thigh,0,-.402,0)
    limbs.push({arm,elbow,thigh,shin,side})
    const a=.202*side
    shape(arm,cloth,a,1.114,0,.137,.132,.137)
    shape(arm,cloth,a,1.389,0,.165,.157,.175)
    fabric(arm,cloth,a,[[1.11,.064],[1.15,.074],[1.17,.064],[1.196,.074],[1.214,.069],[1.24,.071],[1.353,.079],[1.409,.08]])
    fabric(arm,trim,a,[[1.215,.074],[1.23,.076]])
    shape(elbow,ink,a,.847,0,.105,.072,.114)
    fabric(elbow,cloth,a,[[.855,.05],[.873,.064],[.91,.057],[.944,.061],[.965,.066],[.988,.058],[1.04,.069],[1.055,.058],[1.112,.066]])
    shape(elbow,ink,a,.8,0,.09,.137,.094)
    shape(elbow,ink,a,.817,.043,.057,.078,.05,-.24)
    const x=.09*side
    fabric(thigh,dark,x,[[.467,.069,.072],[.541,.079,.089],[.571,.084,.089],[.597,.075,.088],
      [.655,.082,.095],[.766,.095,.107],[.899,.09,.121]])
    shape(thigh,straps,x*1.72,.711,-.013,.051,.15,.138,0,true)
    fabric(shin,dark,x,[[.145,.067],[.17,.078],[.18,.065],[.22,.068],[.24,.061],[.3,.069],
      [.37,.072,.077,-.012],[.405,.073],[.438,.082],[.457,.068],[.49,.073]])
    shape(shin,ink,x,.487,.037,.133,.14,.103)
    shape(shin,0x604631,x,.124,.011,.135,.18,.17)
    shape(shin,0x74543b,x,.083,.057,.144,.142,.27)
    shape(shin,rubber,x,.044,.057,.15,.075,.3)
    shape(shin,rubber,x,.045,.124,.15,.075,.178)
    shape(shin,0xb89256,x,.15,.06,.091,.054,.012,.5,true)
  }
  // Wraparound sunglasses and a knitted cap.
  shape(head,skin,0,1.609,.045,.197,.258,.228)
  shape(head,skin,0,1.569,.156,.041,.074,.046,-.38)
  shape(head,ink,0,1.641,.012,.211,.231,.218)
  if(!walker)shape(head,0x322523,0,1.534,.072,.179,.099,.155)
  shape(head,ink,0,1.61,.136,.2,.041,.038)
  for(const s of [-1,1]){
    shape(head,ink,s*.051,1.608,.145,.096,.062,.045)
    shape(head,0x354953,s*.051,1.613,.154,.089,.047,.036)
    shape(head,skin,s*.098,1.588,.038,.036,.059,.047)
  }
  shape(head,walker?0xf2b331:ink,0,1.693,.027,.234,.177,.262)
  shape(head,walker?0xd78325:dark,0,1.658,.027,.247,.087,.269)
  const body=new T.SkinnedMesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,roughness:.86}))
  for(const g of parts) g.dispose()
  body.add(hips)
  body.bind(new T.Skeleton(bones))
  body.scale.setScalar(walker?.944:1.048)
  body.castShadow=body.receiveShadow=true
  body.frustumCulled=false
  function pose(t,step,wave){
    const swing=walker?sin(step):0
    hips.position.y=.89+(walker?.014*cos(2*step):.004*sin(t*1.3))
    chest.rotation.set(.069+.015*sin(2*t),swing*.095,.025*sin(1.5*t))
    head.rotation.set(-.058+.075*sin(t*1.3),.22*sin(t)-wave*.15,.05*wave)
    for(const {side,arm,elbow,thigh,shin} of limbs){
      const raise=side===1?wave:0
      arm.rotation.set(.305*swing*side-.13,0,side*.15+raise*.92)
      elbow.rotation.set(-.28,.08,raise*(1.88+.345*sin(6*t)))
      thigh.rotation.set(-.325*swing*side-.052,0,.042*side)
      shin.rotation.x=.09+(walker?.47*Math.max(0,cos(step)*side):0)
    }
  }
  return {body,pose}
}

function birdGeometry(outline){
  const positions=[],indices=[]
  for(let i=0;i<outline.length;i++){
    positions.push(...outline[i])
    if(i>1)indices.push(0,i-1,i)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function raptors(group,road){
  const mat=new T.MeshBasicMaterial({color:0x343233,side:T.DoubleSide})
  const flight=birdGeometry([[0,0,0],[0,0,.16],[.47,.048,.16],[.92,.08,.09],
    [1,.095,.056],[.8,.09,.02],[.98,.09,-.005],[.81,.08,-.048],
    [.94,.08,-.084],[.74,.065,-.115],[.88,.075,-.156],
    [.61,.057,-.172],[.32,.01,-.14],[0,0,-.12]])
  const torso=birdGeometry([[0,0,0],[0,.014,.34],[.057,.05,.226],[.076,0,-.12],
    [.119,.025,-.33],[0,.04,-.36],[-.119,.025,-.33],[-.076,0,-.12],[-.057,.05,.226],[0,.014,.34]])
  const count=9, dummy=new T.Object3D()
  const flock=[torso,flight,flight.clone().scale(-1,1,1)].map(g=>{
    const mesh=new T.InstancedMesh(g,mat,count)
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    group.add(mesh)
    return mesh
  })
  return (s,t)=>{
    const area=Math.floor(s/210)
    for(let i=0;i<count;i++){
      const cell=area+Math.floor(i/3)-1
      const pivot=road.at(cell*210+103)
      const phase=t*(.245+.021*(i%3))+cell*3.1+i*1.06
      const radius=21+6*(i%3), flap=Math.max(0,sin(.75*t+i))
      dummy.position.copy(pivot)
      dummy.position.x+=sin(phase)*radius
      dummy.position.z+=cos(phase)*radius
      dummy.position.y+=20+i%3*6+sin(phase*2)*1.8
      for(let j=0;j<3;j++){
        dummy.rotation.set(0,phase+PI*.5,.14+(j===0?0:(j===1?1:-1)*(.15+flap*.46*sin(7*t+i))))
        dummy.updateMatrix()
        flock[j].setMatrixAt(i,dummy.matrix)
      }
    }
    flock.forEach(mesh=>{mesh.instanceMatrix.needsUpdate=true})
  }
}

function release(root){
  const geometries=new Set(),materials=new Set()
  root.traverse(node=>{
    if(!node.isMesh)return
    if(node.isSkinnedMesh)node.skeleton.dispose()
    if(node.isInstancedMesh)node.dispose()
    geometries.add(node.geometry)
    materials.add(node.material)
  })
  geometries.forEach(g=>g.dispose())
  materials.forEach(m=>{m.map?.dispose();m.dispose()})
  root.removeFromParent()
}

function mountainGoat(){
  const root=new T.Group(),head=new T.Group(),legs=[]
  const fur=new T.MeshStandardMaterial({color:0x795137,roughness:1})
  const mane=new T.MeshStandardMaterial({color:0x9a704b,roughness:1})
  const dark=new T.MeshStandardMaterial({color:0x382b24,roughness:1})
  function oval(parent,mat,x,y,z,a,b,c){
    const m=new T.Mesh(new T.SphereGeometry(1,12,9),mat)
    m.scale.set(a,b,c);m.position.set(x,y,z)
    m.castShadow=m.receiveShadow=true;parent.add(m)
    return m
  }
  function link(parent,mat,a,b,r1,r2){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),delta=to.clone().sub(from)
    const m=new T.Mesh(new T.CylinderGeometry(r2,r1,delta.length(),8),mat)
    m.position.copy(from).lerp(to,.5)
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize())
    m.castShadow=true;parent.add(m)
  }
  oval(root,fur,0,1.03,0,.31,.36,.69)
  oval(root,mane,0,1.1,.38,.34,.42,.34)
  oval(root,fur,0,1.12,-.58,.13,.14,.22)
  head.position.set(0,1.13,.43);root.add(head)
  oval(head,mane,0,.18,.17,.23,.32,.25)
  oval(head,fur,0,.39,.35,.20,.22,.26)
  oval(head,dark,0,.32,.55,.14,.12,.17)
  for(const side of [-1,1]){
    const ear=oval(head,fur,side*.22,.42,.27,.16,.063,.09)
    ear.rotation.z=side*.28
    oval(head,dark,side*.166,.43,.45,.032,.036,.038)
    const horn=[[side*.105,.52,.26],[side*.15,.72,.17],[side*.16,.82,.02],[side*.15,.83,-.07]]
    for(let i=0;i<3;i++)link(head,dark,horn[i],horn[i+1],.069-i*.018,.052-i*.017)
    for(const z of [-.4,.39]){
      const leg=new T.Group();leg.position.set(side*.19,.94,z);root.add(leg);legs.push(leg)
      link(leg,fur,[0,0,0],[0,-.45,z<0?-.07:.025],.115,.073)
      link(leg,dark,[0,-.43,z<0?-.07:.025],[0,-.88,0],.071,.046)
      oval(leg,dark,0,-.90,.035,.073,.068,.115)
    }
  }
  return {root,pose(t){head.rotation.x=.19+.32*Math.sin(t*.57);head.rotation.y=.17*Math.sin(t*.39)}}
}

export function createLife(scene,road,groundPoint) {
  const group=new T.Group()
  group.name='Trail life'
  scene.add(group)
  const guide=hiker(false), walker=hiker(true)
  group.add(guide.body,walker.body)
  const soar=raptors(group,road)
  const goats=[]
  if(['manali','shimla'].includes(road.route.id)){
    for(let i=0;i<2;i++){
      const goat=mountainGoat()
      group.add(goat.root);goats.push(goat)
    }
  }
  const bank=road.route.id==='big-sur'?-1:1
  function onVerge(object,s,d){
    object.position.copy(road.at(s,bank*d))
    object.position.y-=.018+(d-5.2)*.09
  }
  let disposed=false,fox,mixer,survey,run,den,started,escape=1
  new GLTFLoader().load('/nature/fox.glb',gltf=>{
    if(disposed){release(gltf.scene);return}
    fox=gltf.scene
    fox.scale.setScalar(.0098)
    fox.visible=false
    fox.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false}})
    mixer=new T.AnimationMixer(fox)
    survey=mixer.clipAction(T.AnimationClip.findByName(gltf.animations,'Survey')).play()
    run=mixer.clipAction(T.AnimationClip.findByName(gltf.animations,'Run')).play()
    group.add(fox)
  },undefined,()=>console.warn('Wildlife model could not be loaded.'))

  function update(s,t,dt){
    if(disposed)return
    soar(s,t)
    for(const [i,goat] of goats.entries()){
      const site=170+Math.round((s-170)/560)*560+i*4
      const visible=site>0&&site<road.length-10&&Math.abs(s-site)<100
      goat.root.visible=visible
      if(visible){
        const p=groundPoint(site,11+i*3)
        goat.root.position.copy(p);goat.root.position.y-=.11
        goat.root.rotation.y=heading(road.frame(site).f)+(i?Math.PI:0)
        goat.pose(t+i*2)
      }
    }
    const stop=38+Math.round((s-38)/290)*290
    const visible=stop>=0&&stop<road.length-12&&Math.abs(s-stop)<132
    guide.body.visible=walker.body.visible=visible
    if(visible){
      const {f,r}=road.frame(stop)
      onVerge(guide.body,stop,5.89)
      guide.body.rotation.y=heading(r.multiplyScalar(-bank).addScaledVector(f,Math.tanh((s-stop)/10)*.83))
      guide.pose(t,0,1-smoothstep(Math.abs(s-stop),9,56))
      const theta=.23*t+stop, distance=4*sin(theta)
      const u=stop+7+distance
      onVerge(walker.body,u,5.82)
      walker.body.rotation.y=heading(road.frame(u).f)-bank*Math.acos(Math.tanh(9*cos(theta)))
      walker.pose(t,Math.asin(sin(theta))*4*PI*2/1.22*Math.sign(cos(theta)),0)
    }
    if(!fox)return
    const burrow=85+Math.round((s-85)/407)*407
    fox.visible=burrow>0&&burrow+17<road.length&&Math.abs(s-burrow)<112
    if(!fox.visible)return
    // Run away from the bike once. A stopped rider can watch it settle,
    // and a rider returning from the other end approaches a fresh encounter.
    if(den!==burrow){den=burrow;started=undefined}
    if(started===undefined&&Math.abs(s-den)<34){
      escape=s>den?-1:1
      started=t
    }
    const elapsed=started===undefined?0:t-started
    const progress=smoothstep(elapsed,0,3.8)
    const dash=smoothstep(elapsed,0,.55)*(1-smoothstep(elapsed,3.2,3.8))
    const u=burrow+16*progress*escape
    onVerge(fox,u,5.48+.34*progress)
    fox.rotation.y=heading(road.frame(u).f)+(escape<0?PI:0)-bank*escape*(1-dash)*.65
    run.setEffectiveWeight(dash)
    survey.setEffectiveWeight(1-dash)
    mixer.update(Math.min(dt,.1))
  }
  function dispose(){
    disposed=true
    mixer?.stopAllAction()
    release(group)
  }
  return {update,dispose}
}
