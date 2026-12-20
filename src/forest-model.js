import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {windMaterial} from './forest.js'

// Bake the model's node transforms into a common, normalized instance space.
export async function loadFir(renderer,clock){
  const textures=new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer)
  try{
    const loader=new GLTFLoader().setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder)
    async function load(name){
    const gltf=await loader.loadAsync('/nature/'+name+'.glb')
    gltf.scene.updateMatrixWorld(true)
    const box=new T.Box3().setFromObject(gltf.scene),size=box.getSize(new T.Vector3())
    const center=box.getCenter(new T.Vector3()),width=Math.max(size.x,size.z)
    const normalize=new T.Matrix4().makeScale(1/width,1/size.y,1/width)
      .multiply(new T.Matrix4().makeTranslation(-center.x,-center.y,-center.z))
    const parts=[]
    gltf.scene.traverse(o=>{
      if(!o.isMesh)return
      const geometry=o.geometry.clone()
      // Quantized glTF positions must be expanded before applying metre-scale
      // transforms, or writing back to the integer attribute corrupts them.
      const p=geometry.getAttribute('position')
      const xyz=new Float32Array(p.count*3)
      for(let i=0;i<p.count;i++){
        xyz[i*3]=p.getX(i);xyz[i*3+1]=p.getY(i);xyz[i*3+2]=p.getZ(i)
      }
      geometry.setAttribute('position',new T.BufferAttribute(xyz,3))
      geometry.applyMatrix4(o.matrixWorld).applyMatrix4(normalize)
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
      windMaterial(o.material,clock)
      parts.push({geometry,material:o.material})
    })
    return parts.length?parts:null
    }
    return await Promise.all(['norway-spruce-lod2','scots-pine-lod2'].map(load))
  }catch(e){
    console.warn('Using procedural firs because the pine model could not load.',e)
    return null
  }finally{textures.dispose()}
}
