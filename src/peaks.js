import * as T from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'
import { random } from './materials.js'

const { cos, sin, abs, max, min, PI } = Math
const { smoothstep, lerp } = T.MathUtils

// Two independent ranges. The range is sampled on a polar grid, but
// elevations and folds are calculated in metres to avoid radial streaks.
function ridge(id, close, noise) {
  const around = close ? 768 : 960
  const rows = close ? 7 : 28
  const step = 2 * PI / around
  const vertices = [], triangles = []
  const coast = id === 'big-sur'
  const foothills = id === 'shimla'
  const fuji = id === 'misaka'
  const amplitude = (close ? 1 : foothills ? .68 : coast ? .47 : 1)*(id==='custom'?.38:1)
  const peaks = []
  const seed = random(217)
  for(let i=0;i<20;i++){
    const a = (i / 20)*PI*2 + (i ? seed()*.13 : -.08)
    const radius=2790+seed()*646
    peaks.push({
      x:sin(a)*radius, z:-cos(a)*radius,
      y:radius*(i===0 ? .427 : i%3===0 ? .39 : .18+seed()*.207),
      slope:.68+seed()*.48
    })
  }
  for (let i=0; i<around; i++) {
    const a = i * step
    // Scale the terrain to water level on the Pacific side of the coast.
    const shore = coast ? smoothstep(sin(a),-.33,.28) : 1
    for (let j=0; j<=rows; j++) {
      const u = j/rows
      const radius = close ? lerp(610,1280,u) : lerp(1570,3560,u)
      const x = sin(a)*radius, z = -cos(a)*radius
      const n = scale => noise.noise(x/scale,z/scale)
      const folds = 158*(.41-abs(n(640))) + 89*(.4-abs(n(340)))
        + 51*n(175)+22*n(96)+13*n(49)+9*n(29)
      let height
      if (close) {
        height = 80 + n(620)*75 + n(257)*32 + n(95)*13 + folds*.10
      } else {
        height = 397 + n(730)*82
        const sx=x+94*n(540)+29*n(248), sz=z+101*n(660)
        for (const p of peaks) {
          const distance=Math.sqrt((p.x-sx)**2+(p.z-sz)**2)
          height=max(height,p.y-distance*p.slope)
        }
        height += folds
        if(fuji){
          const distance = Math.hypot(x-2919,z-1283)
          height = max(height*.54,200+min(1200,1250*max(0,1-distance/2410)**1.7)+folds*.25)
        }
      }
      // Sink the foot of each skirt well below the road.
      const near = smoothstep(u,0,.42)
      const y = lerp(-350,amplitude*height*shore,near)
      vertices.push(x,y,z)
      if (j === rows) continue
      const k = i*(rows+1)+j
      const q = ((i+1)%around)*(rows+1)+j
      triangles.push(k,q,k+1, q,q+1,k+1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setIndex(triangles)
  g.computeVertexNormals()
  return g
}

// Work in coordinates relative to the range, so the surface detail stays
// attached to the mountains when the camera travels kilometres down the road.
const vertexShader = `
  varying vec3 pos;
  varying vec3 n;
  void main() {
    pos = position;
    n = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`

const fragmentShader = `
  varying vec3 pos;
  varying vec3 n;
  uniform sampler2D rockMap;
  uniform sampler2D forestMap;
  uniform sampler2D normalRock;
  uniform vec3 sun;
  uniform float snowLine;
  uniform float coast;
  void main() {
    vec3 N=normalize(n);
    float height=pos.y;
    float d=length(pos.xz);
    vec3 r=normalize(pos);
    // Two planar projections cover a full circle with no texture seam.
    float side=smoothstep(.2,.8,abs(r.x));
    vec2 uvA=vec2(pos.x+pos.y*.36,pos.y-pos.x*.23);
    vec2 uvB=vec2(pos.z-pos.y*.31,pos.y+pos.z*.12);
    float large=mix(texture2D(rockMap,uvA/975.).r,texture2D(rockMap,uvB/907.).r,side);
    float small=mix(texture2D(rockMap,uvA/226.).g,texture2D(rockMap,uvB/274.).g,side);
    vec3 bump=mix(texture2D(normalRock,uvA/822.).xyz,texture2D(normalRock,uvB/776.).xyz,side)*2.-1.;
    vec3 tangent=normalize(vec3(-r.z,0.,r.x));
    vec3 stoneNormal=normalize(N+1.05*(bump.x*tangent+vec3(0.,bump.y,0.)));
    float snowHeight=height-snowLine+(large-.21)*1190.+(small-.15)*740.;
    float slope=mix(N.y,stoneNormal.y,.67);
    float snow=smoothstep(0.,112.,snowHeight+(slope-.68)*760.);
    vec3 rock=vec3(.23,.22,.24)*(.22+large*1.25+small*1.71);
    float trees=texture2D(forestMap,pos.xz/205.+height*.00068).g;
    vec3 wood=mix(vec3(.034,.081,.044),vec3(.185,.248,.097),coast);
    vec3 forest=wood*(.43+trees*4.15);
    float bare=smoothstep(.24,.65,1.-slope + (height-320.)*.00046+large*.39);
    vec3 ground=mix(forest,rock,bare);
    vec3 albedo=mix(ground,vec3(.88,.92,.97)*(.89+.51*small),snow);
    vec3 lightN=normalize(mix(stoneNormal,N,snow*.60));
    float light=max(0.,dot(lightN,sun));
    float ambient=.62+.38*max(0.,N.y);
    vec3 ambientLight=vec3(.22,.36,.61)*ambient;
    vec3 direct=vec3(1.73,1.45,1.12)*light;
    vec3 color=albedo*(ambientLight+direct);
    // Aerosol scattering fades the valley floor first, leaving clear peaks
    // lit warmly on the sun-facing side and blue in the shadows.
    float air=mix(.24,.015,smoothstep(-70.,255.,height)) + d*.000033;
    float sunward=pow(max(0.,dot(r,sun)),4.);
    vec3 mist=mix(vec3(.43,.65,.86),vec3(.98,.86,.68),sunward);
    color=mix(color,mist,air*(1.-snow*.65));
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Fixed mountain volumes provide parallax beside the road. Their feet sink
// below the valley floor and their ridgelines are shaped by several scales
// of erosion noise.
function valleyMountain(seed,noise){
  const rnd=random(seed),n=76,positions=[],indices=[]
  const rx=650+rnd()*120,rz=650+rnd()*120,angle=rnd()*Math.PI
  const ca=Math.cos(angle),sa=Math.sin(angle),peak=410+rnd()*150
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=2*i/n-1,v=2*j/n-1
    const x=u*rx*ca-v*rz*sa,z=u*rx*sa+v*rz*ca
    const radial=Math.hypot(u,v)
    const envelope=Math.max(0,1-radial)
    const bend=v+.15*Math.sin(u*5+seed)+.12*noise.noise(x/300,z/300)
    const ridge=Math.max(0,1-Math.abs(bend))
    const folds=58*(.45-Math.abs(noise.noise(x/175,z/175)))+
      28*noise.noise(x/85,z/85)+13*noise.noise(x/38,z/38)+6*noise.noise(x/19,z/19)
    const y=-165+Math.pow(envelope,1.18)*(peak+165)*(.72+.4*ridge)+folds*Math.min(1,envelope*6)
    positions.push(x,y,z)
    if(i<n&&j<n){
      const k=j*(n+1)+i
      indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setIndex(indices);g.computeVertexNormals()
  return g
}

export function createPeaks(mat,road,sunDirection) {
  if(road.route.terrain==='plains')return new T.Group()
  const id=road.route.id
  const seed = {manali:427,shimla:104,'big-sur':226,misaka:210}
  const noise=new SimplexNoise({random:random(seed[id] ?? 226)})
  const group = new T.Group()
  const skyline=new T.Group()
  group.add(skyline)
  group.name='Alpine skyline'
  const material=new T.ShaderMaterial({
    uniforms:{
      sun:{value:sunDirection},
      rockMap:{value:mat.maps.rock_face_03_diff_1k},
      normalRock:{value:mat.maps.rock_face_03_nor_gl_1k},
      forestMap:{value:mat.maps.aerial_grass_rock_diff_1k},
      snowLine:{value: {'big-sur':5000,misaka:818,shimla:725,custom:5000}[id] ?? 594 },
      coast:{value:id==='big-sur'?1:0}
    },
    vertexShader,fragmentShader
  })
  for (const close of [true,false]) {
    const mesh=new T.Mesh(ridge(id,close,noise),material)
    mesh.name=close?'Foothills':'High summits'
    mesh.renderOrder=close?10:11
    skyline.add(mesh)
  }
  const rnd=random(481),spacing=Math.max(1050,road.length/11)
  const roadSamples=[]
  for(let s=0;s<=road.length;s+=32)roadSamples.push(road.at(s))
  for(let s=200;s<road.length;s+=spacing)for(const side of [-1,1]){
    const center=road.at(s,side*(1100+rnd()*230))
    if(roadSamples.some(p=>Math.hypot(p.x-center.x,p.z-center.z)<850))continue
    const mountain=new T.Mesh(valleyMountain(Math.floor(rnd()*100000),noise),material)
    mountain.position.copy(center)
    mountain.name='Valley mountain'
    group.add(mountain)
  }
  group.userData.update=position=>skyline.position.copy(position)
  group.userData.dispose=()=>{
    group.traverse(part=>part.geometry?.dispose())
    material.dispose()
  }
  return group
}
