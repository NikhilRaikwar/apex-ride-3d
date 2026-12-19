import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { paint } from './materials.js'

const trim = 0x181e23, chrome = 0xb9c3c8, glass = 0x243b4c

// Static parts are batched once per model. Local -Z points down the bonnet.
function parts() {
  const shapes = []
  function add(geo, color) {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.deleteAttribute('uv')
    const attr = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    const c = new T.Color(color)
    for (let i = 0; i < attr.count; i++) attr.setXYZ(i, c.r, c.g, c.b)
    g.setAttribute('color', attr)
    shapes.push(g)
  }
  function box(x,y,z,w,h,d,color) {
    add(new T.BoxGeometry(w,h,d).translate(x,y,z), color)
  }
  // Cross-sections [height, half width, front, rear, chamfer].
  function shell(color, ...rings) {
    const points = []
    const strips = rings.map(([y,w,f,b,k]) => [
      [-w+k,y,f],[w-k,y,f],[w,y,f+k],[w,y,b-k],
      [w-k,y,b],[-w+k,y,b],[-w,y,b-k],[-w,y,f+k],
    ])
    for(let j=1;j<strips.length;j++) {
      const a=strips[j-1], b=strips[j]
      for(let i=0;i<8;i++) {
        const n=(i+1)%8
        points.push(...a[i], ...b[i], ...b[n], ...a[i], ...b[n], ...a[n])
      }
    }
    const a=strips[0], b=strips.at(-1)
    for(let i=1;i<7;i++)points.push(...a[0], ...a[i], ...a[i+1], ...b[0], ...b[i+1], ...b[i])
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    g.computeVertexNormals()
    add(g,color)
  }
  return {add,box,shell,bake:()=>mergeGeometries(shapes)}
}

function wheelGeometry() {
  const p=parts()
  function disc(r,d,color) {
    p.add(new T.CylinderGeometry(r,r,d,20).rotateZ(Math.PI/2),color)
  }
  disc(.333,.209,0x141619)
  disc(.227,.22,0x42494b)
  disc(.082,.24,chrome)
  for(let i=0;i<4;i++)p.add(new T.BoxGeometry(.231,.415,.036).rotateX(i*Math.PI/4),chrome)
  return p.bake()
}

function coachwork(van, paintColor) {
  const p=parts(), {box,shell}=p
  const end=van?2.34:2.01
  const belt=van?1.12:.969, top=van?1.97:1.49
  const tail=van?2.07:1.39
  const jamb=van ? .835 : .725
  shell(trim,[.215,.74,-end+.19,end-.17,.1],[.41,.853,-end,end,.148])
  shell(paintColor,[.408,.852,-end,end,.15],[.7,.875,-end-.028,end,.137],
    [belt,.85,-end+.2,end-.11,.127])
  shell(glass,[belt,.843,van?-1.77:-1.35,end-.145,.093],
    [top,jamb,van?-1.015:-.48,tail,.104])
  shell(paintColor,[top,jamb+.008,van?-1.021:-.52,tail+.052,.094],
    [top+.074,jamb-.079,van?-.90:-.397,tail-.054,.089])
  box(0,.465,-end-.028,1.15,.174,.064,trim)
  box(0,.482,-end-.061,.444,.109,.018,van?0xfcbc26:0xd7dbe2)
  box(0,.486,-end-.074,.317,.025,.016,0x353c44)
  box(0,.722,-end-.042,.823,.188,.037,trim)
  for(let i=0;i<3;i++)box(0,.667+i*.056,-end-.064,.79,.012,.018,chrome)
  box(0,.635,end+.01,.458,.111,.04,van?0xffbc28:0xf6f5de)
  box(0,.699,end+.024,.366,.026,.024,trim)
  box(0,.478,end+.003,1.366,.053,.024,trim)
  box(0,.825,end+.021,.096,.075,.013,chrome)
  box(0,top-.034,tail+.062,.445,.045,.056,0xff1511)
  if(van) {
    box(0,1.33,end-.168,.05,1.09,.051,trim)
    box(0,top+.196,-.31,.478,.18,.28,0xffb005)
    box(0,top+.194,-.31,.41,.058,.29,trim)
    for(const z of [.16,1.48])box(0,top+.129,z,1.497,.053,.07,trim)
  }
  for(const side of [-1,1]) {
    for(const z of van?[-.036,1.242]:[.249]){
      const contour=van ? .012 : .117
      const bar=new T.BoxGeometry(.049,top-belt,.125)
      bar.rotateZ(side*Math.atan(contour/(top-belt))).translate(side*(jamb+contour/2), (belt+top)/2,z)
      p.add(bar,trim)
      for (const [h0,h1,x0,x1] of [[.42,.7,.852,.875],[.7,belt,.875,.85]]) {
        const seam=new T.BoxGeometry(.008,h1-h0,.011)
        seam.rotateZ(-side*Math.atan((x1-x0)/(h1-h0))).translate(side*(x0+x1)/2,(h0+h1)/2,z)
        p.add(seam,0x414141)
      }
    }
    for(const z of [.017,1.093])box(.865*side,belt-.132,z,.04,.041,.215,chrome)
    box(.866*side,.489,.01,.022,.064,3.59,trim)
    box(.94*side,belt+.082,-1.075,.274,.074,.091,trim)
    box(1.028*side,belt+.118,-1.08,.159,.143,.16,paintColor)
    box(1.028*side,belt+.118,-.995,.14,.11,.014,glass)
    box(.587*side,.745,-end-.039,.37,.178,.071,trim)
    box(.568*side,.74,-end-.074,.276,.123,.011,0x8b97aa)
    for(const x of [.504,.642]){
      p.add(new T.CylinderGeometry(.047,.047,.019,10).rotateX(Math.PI/2)
        .translate(x*side,.74,-end-.083),0xfff5d4)
    }
    box(.558*side,.812,-end-.079,.262,.021,.013,0xf8ffff)
    box(.742*side,.751,-end-.074,.046,.114,.028,0xff970e)
    box(.612*side,.779,end-.008,.289,.171,.05,0x430f08)
    box(.612*side,.779,end+.009,.259,.136,.048,0xff120e)
    box(.612*side,.767,end+.035,.216,.03,.019,0xffb924)
    for(const z of [-1,1]) {
      const axle=wheelbase(van)*z
      const arch=new T.TorusGeometry(.374,.049,6,12,Math.PI).rotateY(Math.PI/2)
      p.add(arch.translate(.863*side,.332,axle), trim)
    }
    if(van)box(.7*side,top+.121,.82,.072,.087,2.56,trim)
  }
  return p.bake()
}
function wheelbase(van) { return van ? 1.52 : 1.274 }

export function createTraffic(scene,road) {
  const root=new T.Group()
  root.name='Touring traffic'
  scene.add(root)
  const lane=road.route.id==='big-sur'?1:-1
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.25,roughness:.38})
  const bodies=[coachwork(false,0x227c97),coachwork(true,0xece8d6),coachwork(false,0xad3e29)]
  const wheel=wheelGeometry()
  const shadowGeometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)
  const shade=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:paint(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'#080710f5');g.addColorStop(.55,'#080710ba');g.addColorStop(1,'#08071000')
    c.fillStyle=g;c.fillRect(0,0,64,64)
  })})
  const pool=[]
  function vehicle(){
    const node=new T.Group(), car=new T.Mesh(bodies[0],metal)
    const wheels=new T.InstancedMesh(wheel,metal,4)
    wheels.frustumCulled=false
    const patch=new T.Mesh(shadowGeometry,shade)
    patch.position.y=.027
    car.castShadow=car.receiveShadow=true
    wheels.castShadow=true
    node.add(car,wheels,patch)
    root.add(node)
    const entry={node,car,wheels,patch}
    pool.push(entry)
    return entry
  }
  const m=new T.Matrix4()
  const run=road.length+114, count=Math.max(1,Math.round(run/430))
  const step=run/count
  const wrap=n=>((n%run)+run)%run
  function update(s,seconds) {
    let visible=0
    const active=[]
    // Same speed within each lane prevents overtaking. Wrap beyond both
    // ends of the playable road. The shared room clock drives all motion.
    for(const dir of [-1,1]){
      const speed=dir>0?13.15:-15.6
      const shift=(dir>0 ? .42 : .68)*step+speed*seconds
      for(let i=0;i<count;i++){
        const along=wrap(shift+i*step)-56
        if(Math.abs(along-s)>390)continue
        const obj=pool[visible++]||vehicle()
        const kind=(i+(dir>0?0:1))%3, van=kind===1
        const {p,f,r}=road.frame(along)
        const d=dir*lane*2.47
        active.push({s:along,d,speed,length:van?4.75:4.1,width:1.92})
        obj.node.visible=true
        obj.car.geometry=bodies[kind]
        obj.node.position.copy(p).addScaledVector(r,d)
        obj.node.up.copy(r).cross(f).normalize()
        obj.node.lookAt(obj.node.position.clone().addScaledVector(f,-dir))
        obj.patch.scale.set(2.75,1,van?6.3:5.58)
        for(let j=0;j<4;j++){
          m.makeRotationX(-dir*shift/.333)
          m.setPosition(j%2 ? .839 : -.839,.333,(j<2?1:-1)*wheelbase(van))
          obj.wheels.setMatrixAt(j,m)
        }
        obj.wheels.instanceMatrix.needsUpdate=true
      }
    }
    for(let i=visible;i<pool.length;i++)pool[i].node.visible=false
    return active
  }
  function dispose(){
    root.removeFromParent()
    for(const obj of pool)obj.wheels.dispose()
    for(const asset of [...bodies,wheel,metal,shade.map,shade,shadowGeometry])asset.dispose()
  }
  return {update,dispose}
}
