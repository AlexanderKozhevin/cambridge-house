import * as T from 'three'
import { unpack } from './model.js'
import { EYE, floorAt } from './walk.js'
import vertexShader from './surface.vert?raw'
import fragmentShader from './surface.frag?raw'

export async function request(file) {
  const response=await fetch('./house/'+file)
  if (!response.ok) throw new Error(file+' HTTP '+response.status)
  return response
}

export async function loadHouse(canvas, progress) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.info.autoReset=false
  renderer.setClearColor(0xe2dfd6)
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(63,1,.022,65)
  camera.up.set(0,0,1)
  const meta=await (await request('model.json')).json()
  let completed=0
  const ready=thing=>{progress(++completed/(meta.maps+6));return thing}
  const loader=new T.TextureLoader(), aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy())
  const texture=async (file,lightmap=false)=>{
    const map=await loader.loadAsync('./house/'+file+'.webp')
    if(lightmap) {
      map.generateMipmaps=false
      map.minFilter=T.LinearFilter
    } else {
      map.colorSpace=T.SRGBColorSpace
      map.wrapS=map.wrapT=T.RepeatWrapping
      map.anisotropy=aniso
    }
    return ready(map)
  }
  const [textures,atlases,levels]=await Promise.all([
    Promise.all(Array.from({length:meta.maps},(_,i)=>texture('surface'+i))),
    Promise.all(meta.floors.map((_,f)=>texture('light'+f,true))),
    Promise.all(meta.floors.map(async (floor,f)=>ready(await unpack(await (await request('floor'+f+'.bin')).arrayBuffer(),floor))))
  ])
  const white=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)
  const palette=new T.DataTexture(new Float32Array(meta.palette.flat()),2,meta.palette.length,T.RGBAFormat,T.FloatType)
  white.needsUpdate=palette.needsUpdate=true
  const mirrorTarget=new T.WebGLRenderTarget(768,512,{depthBuffer:true})
  const mirrorCam=camera.clone(),mirrorMatrix=new T.Matrix4(),cut=new T.Vector4(0,0,0,1)
  const meshes=[],mirrors=[],cache=new Map()
  const material=(f,k)=>{
    const key=f+'-'+k
    if(cache.has(key)) return cache.get(key)
    const surface=new T.ShaderMaterial({
      vertexShader, fragmentShader, toneMapped:false,
      uniforms:{
        palette:{value:palette}, albedo:{value:textures[k-1]||white}, atlas:{value:atlases[f]},
        toneMappingExposure:{value:.72}, cut:{value:cut}, reflection:{value:white},
        mirrorMatrix:{value:mirrorMatrix},isMirror:{value:false}
      },
      side:T.DoubleSide, transparent:k===-1, depthWrite:k!==-1, forceSinglePass:true
    })
    if(k!==-2) cache.set(key,surface)
    return surface
  }
  for (const [f,level] of levels.entries()) {
    const attrs={}
    for(const [name,size,normalized=false] of [['position',3],['normal',3,true],['uv',2],['lightUV',2],['materialId',1],['gi',4,true],['index',1]]) {
      attrs[name]=new T.BufferAttribute(level[name],size,normalized)
    }
    for(const [group,k,start,count,...bounds] of meta.floors[f].batches) {
      const geometry=new T.BufferGeometry()
      for(const [name,attribute] of Object.entries(attrs)) {
        if(name==='index') geometry.setIndex(attribute)
        else geometry.setAttribute(name,attribute)
      }
      geometry.setDrawRange(start,count)
      geometry.boundingBox=new T.Box3(new T.Vector3(...bounds.slice(0,3)),new T.Vector3(...bounds.slice(3)))
      geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new T.Sphere())
      const obj=new T.Mesh(geometry,material(f,k))
      obj.matrixAutoUpdate=false
      obj.userData={f,group,k}
      meshes.push(obj)
      scene.add(obj)
      if(k===-2) mirrors.push(obj)
    }
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight,ratio=w/h
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1,Math.sqrt(4200000/(w*h))))
    renderer.setSize(w,h,false)
    camera.aspect=ratio
    camera.fov=Math.min(84,Math.max(58,2*Math.atan(.98/Math.pow(ratio,.96))*180/Math.PI))
    camera.updateProjectionMatrix()
    const size=w<650?640:960
    mirrorTarget.setSize(Math.round(size*Math.min(1,ratio)),Math.round(size/Math.max(1,ratio)))
  }
  const frustum=new T.Frustum(),viewProjection=new T.Matrix4(),direction=new T.Vector3()
  const planeNormal=new T.Vector3(),center=new T.Vector3()
  // Mirrors occur in separate rooms. Only the visible one on the visitor's side needs a second pass.
  function reflect(p, f) {
    let selected=null,distance=Infinity
    for(const o of mirrors) {
      const u=o.material.uniforms
      u.isMirror.value=false
      u.reflection.value=white
      if (o.userData.f!==f || !frustum.intersectsBox(o.geometry.boundingBox)) continue
      const {group:g}=o.userData
      const inside=(g===2 && p.x>5.1 && p.y<3.77) || (g===5 && p.x>5.1 && p.y>3.63)
        || (g===8 && p.x>5.1 && p.y>2.91) || (g===10 && p.x<3.1 && p.y<4.46)
        || (g===11 && p.x<3.1 && p.y>=4.46) || (g===14 && p.x>5.1 && p.y>=3.04)
        || (g===17 && p.x>5.1 && p.y<3.04)
      const d=o.geometry.boundingBox.distanceToPoint(camera.position)
      if(inside && d<distance) {selected=o;distance=d}
    }
    if(!selected) return
    const box=selected.geometry.boundingBox, group=selected.userData.group
    box.getCenter(center)
    const axis=box.max.x-box.min.x<.03?'x':'y'
    planeNormal.set(0,0,0)
    planeNormal[axis]=group===11||group===17?1:-1
    const at=planeNormal[axis]>0?box.max[axis]:box.min[axis]
    mirrorCam.copy(camera)
    mirrorCam.position[axis]=2*at-camera.position[axis]
    camera.getWorldDirection(direction).reflect(planeNormal)
    mirrorCam.lookAt(direction.add(mirrorCam.position))
    mirrorCam.updateMatrixWorld()
    mirrorMatrix.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse)
    cut.set(planeNormal.x,planeNormal.y,planeNormal.z,-at*planeNormal[axis]-.002)
    selected.visible=false
    renderer.setRenderTarget(mirrorTarget)
    renderer.render(scene,mirrorCam)
    renderer.setRenderTarget(null)
    selected.visible=true
    cut.set(0,0,0,1)
    selected.material.uniforms.isMirror.value=true
    selected.material.uniforms.reflection.value=mirrorTarget.texture
  }
  function render(p) {
    const f=floorAt(p.z), c=Math.cos(p.pitch)
    camera.position.set(p.x,p.y,p.z+EYE)
    camera.lookAt(p.x+Math.sin(p.yaw)*c,p.y+Math.cos(p.yaw)*c,p.z+EYE+Math.sin(p.pitch))
    camera.updateMatrixWorld()
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(viewProjection)
    renderer.info.reset()
    const inStair=p.x>3.04 && p.x<5.2 && p.y>3.47
    for(const o of meshes) {
      const {f:lev,group:g}=o.userData
      const stair=g===1||g===7, shell=g===0||g===6||g===13
      o.visible=lev===f || (lev===f+1 && shell) || (lev===f-1 && stair) ||
        (inStair && (Math.abs(lev-f)<=1 || shell || stair))
    }
    reflect(p,f)
    renderer.render(scene,camera)
    return renderer.info.render
  }
  resize()
  return { render,resize }
}
