import * as T from 'three'
import dem from './manali-dem.json' with { type:'json' }
import wide from './manali-wide-dem.json' with { type:'json' }
import { createLandmarks } from './landmarks.js'
const raw=atob(dem.data),data=new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer)
const {clamp,smoothstep}=T.MathUtils
export const terrainQuality={value:1}
export function elevation(x,z){
  const u=clamp((x-dem.x0)/dem.step,0,dem.width-1.001)
  const v=clamp((z-dem.z0)/dem.step,0,dem.height-1.001)
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
  const read=(x,y)=>data.getInt16(2*(y*dem.width+x),true)
  return T.MathUtils.lerp(T.MathUtils.lerp(read(i,j),read(i+1,j),a),
    T.MathUtils.lerp(read(i,j+1),read(i+1,j+1),a),b)
}
const base=elevation(0,0)
const wideRaw=atob(wide.data),wideData=new DataView(Uint8Array.from(wideRaw,c=>c.charCodeAt(0)).buffer)
function wideHeight(x,z){
  const u=clamp((x-wide.x0)/wide.step,0,wide.width-1.001)
  const v=clamp((z-wide.z0)/wide.step,0,wide.height-1.001)
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
  const read=(x,y)=>wideData.getInt16(2*(y*wide.width+x),true)
  return T.MathUtils.lerp(T.MathUtils.lerp(read(i,j),read(i+1,j),a),
    T.MathUtils.lerp(read(i,j+1),read(i+1,j+1),a),b)
}
export function prepareManali(route){
  if(route.id!=='manali')return route
  const points=route.points.map(p=>[p[0],elevation(p[0],p[2])-base,p[2]])
  const heights=points.map(p=>p[1])
  for(let i=0;i<points.length;i++){
    let sum=0,weight=0
    for(let k=-3;k<=3;k++){
      const w=4-Math.abs(k)
      sum+=heights[clamp(i+k,0,points.length-1)]*w;weight+=w
    }
    const prev=points[i-1],limit=prev?Math.hypot(points[i][0]-prev[0],points[i][2]-prev[2])*.15:0
    points[i][1]=prev?clamp(sum/weight,prev[1]-limit,prev[1]+limit):0
  }
  return {...route,points,source:'© OpenStreetMap contributors · Mapzen/AWS elevation'}
}

export function createRealTerrain(scene,road,mat){
  const cells=new Map(),cell=96
  const river=[]
  let last=-130
  for(let s=0;s<=road.length;s+=24){
    let best=Infinity,d=-130
    for(let side=-90;side>=-320;side-=10){
      const p=road.at(s,side)
      const score=elevation(p.x,p.z)+Math.abs(side-last)*.08+Math.abs(side+145)*.025
      if(score<best){best=score;d=side}
    }
    last=d
    const p=road.at(s,d)
    river.push({x:p.x,z:p.z,y:elevation(p.x,p.z)-base-1.3,s})
  }
  // Smooth the channel centre and water level over neighbouring samples.
  const smooth=river.map((p,i)=>{
    const out={x:0,z:0,y:0,s:p.s};let count=0
    for(let k=-2;k<=2;k++){
      const q=river[clamp(i+k,0,river.length-1)],w=3-Math.abs(k)
      for(const key of ['x','z','y'])out[key]+=q[key]*w
      count+=w
    }
    for(const key of ['x','z','y'])out[key]/=count
    return out
  })
  const channels=new Map()
  for(const p of smooth){
    const key=Math.floor(p.x/cell)+','+Math.floor(p.z/cell)
    if(!channels.has(key))channels.set(key,[])
    channels.get(key).push(p)
  }
  for(let s=0;s<=road.length;s+=4){
    const p=road.at(s),key=Math.floor(p.x/cell)+','+Math.floor(p.z/cell)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(p)
  }
  function ground(x,z){
    let d2=Infinity,y=0
    const cx=Math.floor(x/cell),cz=Math.floor(z/cell)
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      for(const p of cells.get((cx+i)+','+(cz+j))||[]){
        const d=(p.x-x)**2+(p.z-z)**2
        if(d<d2){d2=d;y=p.y}
      }
    }
    const h=elevation(x,z)-base
    // Flatten the road corridor before blending back into the measured hillside.
    let result=T.MathUtils.lerp(y-.95,h,smoothstep(Math.sqrt(d2),36,145))
    let rd=Infinity,level=0
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
      for(const p of channels.get((cx+i)+','+(cz+j))||[]){
        const q=(p.x-x)**2+(p.z-z)**2
        if(q<rd){rd=q;level=p.y}
      }
    if(rd<55**2){
      const d=Math.sqrt(rd),strength=1-smoothstep(d,17,55)
      result=T.MathUtils.lerp(result,level-2.8,strength)
    }
    return result
  }
  const group=new T.Group()
  group.name='Manali elevation terrain'
  scene.add(group)
  const surface=mat.field.clone()
  surface.normalMap=null
  surface.onBeforeCompile=shader=>{
    shader.uniforms.rockTex={value:mat.maps.rock_face_03_diff_1k}
    shader.uniforms.grassTex={value:mat.maps.aerial_grass_rock_diff_1k}
    shader.uniforms.terrainQuality=terrainQuality
    shader.uniforms.snowCover=mat.snow
    shader.vertexShader='varying vec3 terrainPos; varying vec3 terrainN;\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nterrainPos=position; terrainN=normal;')
    shader.fragmentShader=`
      uniform sampler2D rockTex;
      uniform sampler2D grassTex;
      uniform float terrainQuality;
      uniform float snowCover;
      varying vec3 terrainPos;
      varying vec3 terrainN;
      float terrainHash(vec2 p){
        return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
      }
      float terrainNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(terrainHash(i),terrainHash(i+vec2(1.,0.)),f.x),
          mix(terrainHash(i+vec2(0.,1.)),terrainHash(i+1.),f.x),f.y);
      }
      vec3 terrainTri(sampler2D tex,vec3 p,vec3 n){
        vec3 w=pow(abs(n),vec3(4.));
        w/=max(.001,w.x+w.y+w.z);
        return texture2D(tex,p.zy).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+
          texture2D(tex,p.xy).rgb*w.z;
      }
    `+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 tn=normalize(terrainN);
      float steep=1.-abs(tn.y);
      float patches=terrainNoise(terrainPos.xz*.008);
      float detail=terrainNoise(terrainPos.xz*.029+vec2(19.,7.));
      vec3 grass,rock;
      if(terrainQuality>.5){
        grass=terrainTri(grassTex,terrainPos*.067,tn);
        rock=terrainTri(rockTex,terrainPos*.047,tn);
      }else{
        grass=texture2D(grassTex,terrainPos.xz*.067).rgb;
        rock=texture2D(rockTex,vec2(terrainPos.x+terrainPos.z,terrainPos.y)*.047).rgb;
      }
      float exposed=smoothstep(.13,.53,steep+(patches-.5)*.21);
      float distanceFade=smoothstep(65.,310.,length(cameraPosition-terrainPos));
      float canopy=terrainNoise(terrainPos.xz*.095)+.45*terrainNoise(terrainPos.xz*.21);
      vec3 distantGrass=mix(vec3(.045,.105,.034),vec3(.145,.205,.066),
        clamp(patches*.67+detail*.23+canopy*.14,0.,1.));
      distantGrass*=.70+canopy*.38;
      vec3 meadow=mix(grass*mix(vec3(.76,1.13,.74),vec3(1.05,1.19,.79),patches),
        distantGrass,distanceFade*.94);
      vec3 stone=rock*mix(vec3(.76,.79,.76),vec3(1.17,1.08,.95),detail);
      diffuseColor.rgb=mix(meadow,stone,exposed)*(.84+.22*detail);
      float snow=smoothstep(760.,940.,terrainPos.y+patches*130.-steep*230.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.86,.91),snow);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.83,.88)*(.86+.14*detail),snowCover*.92);
    `)
  }
  for(let j=0;j<dem.height-1;j+=32)for(let i=0;i<dem.width-1;i+=32){
    const nx=Math.min(32,dem.width-1-i),nz=Math.min(32,dem.height-1-j)
    const pos=[],uv=[],colors=[],idx=[]
    for(let b=0;b<=nz;b++)for(let a=0;a<=nx;a++){
      const x=dem.x0+(i+a)*dem.step,z=dem.z0+(j+b)*dem.step,y=ground(x,z)
      pos.push(x,y,z);uv.push(x/12,z/12)
      const shade=.86+.07*Math.sin(x*.018)*Math.cos(z*.013)
      colors.push(shade,shade,shade)
      if(a&&b){
        const k=b*(nx+1)+a
        idx.push(k-nx-2,k-1,k,k-nx-2,k,k-nx-1)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx);g.computeVertexNormals()
    const mesh=new T.Mesh(g,surface)
    mesh.receiveShadow=true;group.add(mesh)
  }
  const minX=dem.x0,maxX=minX+(dem.width-1)*dem.step
  const minZ=dem.z0,maxZ=minZ+(dem.height-1)*dem.step
  for(let j=0;j<wide.height-1;j+=24)for(let i=0;i<wide.width-1;i+=24){
    const nx=Math.min(24,wide.width-1-i),nz=Math.min(24,wide.height-1-j)
    const pos=[],uv=[],colors=[],idx=[]
    for(let b=0;b<=nz;b++)for(let a=0;a<=nx;a++){
      const x=wide.x0+(i+a)*wide.step,z=wide.z0+(j+b)*wide.step
      const outside=Math.max(minX-x,x-maxX,minZ-z,z-maxZ)
      const h=wideHeight(x,z)-base-35*(1-smoothstep(outside,0,400))
      pos.push(x,h,z);uv.push(x/12,z/12);colors.push(.88,.88,.88)
      if(a&&b){
        const cx=x-wide.step/2,cz=z-wide.step/2
        if(cx>minX+100&&cx<maxX-100&&cz>minZ+100&&cz<maxZ-100)continue
        const k=b*(nx+1)+a
        idx.push(k-nx-2,k-1,k,k-nx-2,k,k-nx-1)
      }
    }
    if(!idx.length)continue
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx);g.computeVertexNormals()
    group.add(new T.Mesh(g,surface))
  }
  const landmarks=createLandmarks(scene,road,mat,ground,smooth)
  return {ground,river:smooth,falls:landmarks.falls,update:landmarks.update,dispose(){
    landmarks.dispose();surface.dispose()
    group.removeFromParent()
    group.traverse(o=>o.geometry?.dispose())
  }}
}
