import { loadHouse, request } from './scene.js'
import { Walk, area, floorAt, pose, STARTS } from './walk.js'
import { bindLook, turn } from './look.js'

const $ = id=>document.getElementById(id)
const canvas=$('room'), hud=$('hud'), loader=$('loading'), progress=document.querySelector('progress')
const plan=$('mapDialog'), guide=$('guide'), stick=$('stick'), debug=$('debug')
// Mark the subject of the view. The kitchen and fireplace cameras share a standing point.
const subjects=[
  [1.05,1.56],[6.0,1.95],[1.50,5.37],[6.05,5.39],[3.57,4.94],
  [4.16,3.55],[1.61,1.62],[1.61,5.57],[5.33,1.50],[6.12,4.94],
  [1.57,1.20],[1.38,5.20],[6.04,1.43],[6.05,5.07],[4.38,1.28],[4.18,2.71]
]
const pad=n=>String(n).padStart(2,'0')
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const diagnostic=import.meta.env.DEV && new URLSearchParams(location.search).has('diagnostics')
const floorButtons=[...document.querySelectorAll('[data-floor]')]
const planButtons=[...document.querySelectorAll('[data-plan]')]
const viewName=v=>v[0].replace(/^[0-9.]+\s+/,'')
const fullscreen=async()=>{
  if(!document.fullscreenEnabled) return
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { $('full').hidden=true }
}
function failure(error) {
  console.error(error)
  loader.hidden=false
  loader.classList.remove('ready')
  progress.hidden=true
  $('status').textContent=error.message.includes('WebGL')?'Для прогулки нужен браузер с WebGL 2. Включите аппаратное ускорение.':'Не удалось загрузить дом. Проверьте подключение к сети.'
  $('retry').hidden=false
  $('retry').onclick=()=>location.reload()
}

async function main() {
  const [tour,house]=await Promise.all([(await request('tour.json')).json(),loadHouse(canvas,n=>{progress.value=3+n*92})])
  const world=new Walk(tour)
  let index=0, p=pose(tour,0), observerZ=p.z, manual=false, requested=0, prevTime=0
  let joystick=null, vx=0, vy=0, lastCaption='', fading=0
  const keys=new Set(), moveKeys=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']
  const busy=()=>plan.open||guide.open
  const active=()=>hud.classList.add('moved')
  function resetStick() {
    joystick=null
    vx=vy=0
    stick.firstElementChild.style.transform=''
  }
  function clear(){keys.clear();look.reset();resetStick();prevTime=0}
  function caption() {
    const f=floorAt(p.z)
    const selected=tour.views[index]
    const closeToView=!manual || (f===selected[1] && Math.hypot(p.x-selected[2],p.y-selected[3])<.29)
    const label=closeToView?viewName(selected):area(p)
    const id=f+'-'+label+'-'+index
    if(id===lastCaption) return
    lastCaption=id
    $('eyebrow').textContent=(f+1)+' этаж'
    $('name').textContent=label
    $('number').innerHTML=pad(index+1)+' <em>/</em> '+tour.views.length
    floorButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===f)))
  }
  function frame(t) {
    requested=0
    const dt=prevTime?clamp((t-prevTime)/1000,.001,.052):1/60
    prevTime=t
    const is=(...codes)=>codes.some(k=>keys.has(k))?1:0
    const forward=is('KeyW','ArrowUp')-is('KeyS','ArrowDown')+vy
    const right=is('KeyD','ArrowRight')-is('KeyA','ArrowLeft')+vx
    const walking=Math.hypot(right,forward)
    if(walking>.001 && !busy()) {
      const scale=(is('ShiftLeft','ShiftRight')?2.52:1.24)*dt/Math.max(walking,1)
      const co=Math.cos(p.yaw),si=Math.sin(p.yaw)
      world.move(p,(si*forward+co*right)*scale,(co*forward-si*right)*scale)
      manual=true
    }
    observerZ+= (p.z-observerZ)*(1-Math.exp(-dt*23))
    caption()
    const stats=house.render({...p,z:observerZ})
    if(diagnostic) {
      debug.hidden=false
      debug.textContent=[p.x,p.y,p.z,p.yaw,p.pitch].map(v=>v.toFixed(2)).join('  ')+' · '+stats.calls+' draws · '+stats.triangles+' tris · '+canvas.width+'×'+canvas.height
    }
    if(walking>.001||Math.abs(observerZ-p.z)>.0001) invalidate()
    else prevTime=0
  }
  function invalidate(){if(!requested)requested=requestAnimationFrame(frame)}
  function go(i) {
    if(plan.open) plan.close()
    if(guide.open) guide.close()
    clear();active()
    index=(i+tour.views.length)%tour.views.length
    clearTimeout(fading)
    $('veil').classList.add('active')
    fading=setTimeout(()=>{
      p=pose(tour,index)
      observerZ=p.z
      canvas.focus({preventScroll:true})
      manual=false
      invalidate()
      requestAnimationFrame(()=>$('veil').classList.remove('active'))
    },reduced?0:130)
  }
  function place(el,x,y) {
    el.style.left=(50+(x-3.49)*100/8.49)+'%'
    el.style.top=clamp(50-(y-3.22)*100/8.49,1.8,98.2)+'%'
  }
  function showFloor(f) {
    $('planImg').src='./house/plan'+f+'.webp'
    $('planImg').alt='План этажа '+(f+1)
    $('views').replaceChildren();$('pins').replaceChildren()
    planButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===f)))
    $('you').hidden=floorAt(p.z)!==f
    place($('you'),p.x,p.y)
    $('you').firstElementChild.style.transform='rotate('+p.yaw+'rad)'
    tour.views.forEach((v,i)=>{
      if(v[1]!==f)return
      const pin=document.createElement('button'), row=document.createElement('button')
      pin.className='pin'
      pin.textContent=pad(i+1)
      pin.title=viewName(v)
      pin.setAttribute('aria-label','Перейти · '+viewName(v))
      place(pin,...subjects[i])
      if(!manual && i===index) {pin.classList.add('current');row.classList.add('current')}
      row.innerHTML='<span>'+pad(i+1)+'</span>'+viewName(v)+'<svg><use href="#right"/></svg>'
      row.onclick=pin.onclick=()=>go(i)
      $('views').append(row)
      $('pins').append(pin)
    })
  }
  function open(dialog) {
    look.release()
    clear();active()
    if(dialog===plan) showFloor(floorAt(p.z))
    dialog.showModal()
  }
  for(const dialog of [plan,guide]) {
    dialog.querySelector('.dismiss').onclick=()=>dialog.close()
    dialog.addEventListener('click',e=>{
      const r=dialog.getBoundingClientRect()
      if(e.target===dialog && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close()
    })
    dialog.addEventListener('close',()=>canvas.focus({preventScroll:true}))
  }
  guide.querySelector('.done').onclick=()=>guide.close()
  floorButtons.forEach((b,i)=>b.onclick=()=>go(STARTS[i]))
  planButtons.forEach((b,i)=>b.onclick=()=>showFloor(i))
  $('map').onclick=()=>open(plan)
  $('help').onclick=()=>open(guide)
  $('full').hidden=!document.fullscreenEnabled
  $('full').onclick=fullscreen
  document.addEventListener('fullscreenchange',()=>{
    $('full').querySelector('use').setAttribute('href',document.fullscreenElement?'#contract':'#expand')
    $('full').title=document.fullscreenElement?'Выйти из полноэкранного режима':'На весь экран (F)'
    $('full').setAttribute('aria-label',$('full').title)
  })
  $('prev').onclick=()=>go(index-1)
  $('next').onclick=()=>go(index+1)
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey)return
    const k=e.code
    if(busy()) {
      if(k==='KeyM' && plan.open && !e.repeat)plan.close()
      return
    }
    if(moveKeys.includes(k)) {e.preventDefault();keys.add(k);active();invalidate();return}
    if(e.repeat)return
    if(k==='Space' && (e.target.tagName!=='BUTTON' || !e.target.matches(':focus-visible'))) {e.preventDefault();go(index+1)}
    if(k==='KeyM')open(plan)
    if(k==='KeyF')fullscreen()
    if(k==='Slash')open(guide)
    if(k==='KeyH')hud.classList.toggle('off')
    if(k==='Escape') {look.release();hud.classList.remove('off')}
    if(['Digit1','Digit2','Digit3'].includes(k))go(STARTS[+k[5]-1])
  })
  window.addEventListener('keyup',e=>keys.delete(e.code))
  const look=bindLook(canvas, {
    onTurn(dx,dy) {
      if(busy()) return
      const scale=1.85/Math.max(400,Math.min(canvas.clientWidth,canvas.clientHeight))
      turn(p,dx,dy,scale)
      active();invalidate()
    },
    onLook(looking) {
      hud.classList.toggle('looking',looking)
      if(looking) {
        if(busy() || document.hidden) look.release()
        active()
      } else {
        clear()
        hud.classList.remove('off')
      }
    }
  })
  function pause(){look.release();clear()}
  window.addEventListener('blur',pause)
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();else invalidate()})
  function push(e) {
    if(e.pointerId!==joystick)return
    const rect=stick.getBoundingClientRect(),limit=rect.width*.32
    const dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2
    const n=Math.max(limit,Math.hypot(dx,dy))
    vx=dx/n;vy=-dy/n
    stick.firstElementChild.style.transform='translate('+vx*limit+'px,'+(-vy*limit)+'px)'
    invalidate()
  }
  stick.onpointerdown=e=>{if(joystick!==null)return;joystick=e.pointerId;stick.setPointerCapture(joystick);active();push(e)}
  stick.onpointermove=push
  stick.onlostpointercapture=resetStick
  window.addEventListener('resize',()=>{house.resize();invalidate()})
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();failure(new Error('Контекст 3D потерян'))})
  canvas.addEventListener('webglcontextrestored',()=>location.reload())
  frame(performance.now())
  progress.value=100
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    loader.classList.add('ready')
    setTimeout(()=>loader.hidden=true,500)
    setTimeout(active,9000)
  }))
}
main().catch(failure)
