import test from 'node:test'
import assert from 'node:assert/strict'
import { bindLook, turn } from '../src/look.js'

test('Looking right moves the sightline toward the right of the current view, including behind the initial heading',()=>{
  for(const angle of [0,Math.PI/2,-1.75,Math.PI,4*Math.PI]) {
    const view={yaw:angle,pitch:0}
    const right=[Math.cos(angle),-Math.sin(angle)]
    const side=()=>Math.sin(view.yaw)*right[0]+Math.cos(view.yaw)*right[1]
    turn(view,100,0,.002)
    assert.ok(side()>0)
    turn(view,-200,0,.002)
    assert.ok(side()<0)
    assert.equal(view.pitch,0)
  }
})

test('Screen up raises the view and down lowers it without rolling over',()=>{
  const view={yaw:1,pitch:0}
  turn(view,0,-100,.002)
  assert.ok(view.pitch>0)
  turn(view,0,200,.002)
  assert.ok(view.pitch<0)
  turn(view,0,1e6,.002)
  assert.equal(view.pitch,-1.42)
  turn(view,0,-1e6,.002)
  assert.equal(view.pitch,1.42)
  assert.equal(view.yaw,1)
})

function fixture() {
  const doc=new EventTarget()
  const view={yaw:0,pitch:0}
  const state={looking:false}
  const canvas={ownerDocument:doc,focus(){},setPointerCapture(){}}
  function lock(target) {
    doc.pointerLockElement=target
    doc.dispatchEvent(new Event('pointerlockchange'))
  }
  canvas.requestPointerLock=()=>lock(canvas)
  doc.exitPointerLock=()=>lock(null)
  const look=bindLook(canvas,{
    onTurn:(x,y)=>turn(view,x,y,.002),
    onLook:looking=>state.looking=looking
  })
  function pointer(type,x=0,y=0,pointerType='mouse',pointerId=1) {
    return canvas['onpointer'+type]({pointerId,button:0,pointerType,clientX:x,clientY:y})
  }
  function move(dx,dy) {
    doc.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:dx,movementY:dy}))
  }
  return {canvas,state,view,look,pointer,move}
}
test('A mouse click enables free look and release stops motion immediately',async()=>{
  const {pointer,state,move,view,look}=fixture()
  pointer('down')
  pointer('move',1,1)
  await pointer('up',1,1)
  assert.equal(state.looking,true)
  move(25,-30)
  assert.deepEqual(view,{yaw:.05,pitch:.06})
  look.release()
  assert.equal(state.looking,false)
  move(99,100)
  assert.deepEqual(view,{yaw:.05,pitch:.06})
})
for(const kind of ['mouse','touch']) {
  test(kind+' drag follows input without locking, including a return to the start',async()=>{
    const {pointer,state,view}=fixture()
    pointer('down',50,60,kind)
    pointer('move',80,30,kind)
    assert.deepEqual(view,{yaw:.06,pitch:.06})
    pointer('move',50,60,kind)
    await pointer('up',50,60,kind)
    assert.equal(state.looking,false)
    assert.deepEqual(view,{yaw:0,pitch:0})
    pointer('down',50,60,kind)
    pointer('cancel',50,60,kind)
    pointer('move',80,30,kind)
    assert.deepEqual(view,{yaw:0,pitch:0})
  })
}
test('Touch taps never lock the mouse and a second finger cannot steal the look gesture',async()=>{
  const {pointer,state,view}=fixture()
  pointer('down',0,0,'touch')
  pointer('move',90,30,'touch',2)
  await pointer('up',0,0,'touch')
  assert.equal(state.looking,false)
  assert.deepEqual(view,{yaw:0,pitch:0})
})
test('With pointer lock denied the visible mouse still controls the view until a second click',async()=>{
  const {pointer,state,view,canvas}=fixture()
  canvas.requestPointerLock=()=>Promise.reject(new Error('Not allowed'))
  pointer('down')
  await pointer('up')
  assert.equal(state.looking,true)
  pointer('move',10,-20)
  assert.deepEqual(view,{yaw:.02,pitch:.04})
  pointer('down',10,-20)
  await pointer('up',10,-20)
  assert.equal(state.looking,false)
  pointer('move',0,0)
  assert.deepEqual(view,{yaw:.02,pitch:.04})
  pointer('down')
  pointer('move',10,20)
  await pointer('up',10,20)
  assert.deepEqual(view,{yaw:.04,pitch:0})
})
test('Moving out of an unlocked window or pressing Escape restores the controls',async()=>{
  const {pointer,state,canvas,look}=fixture()
  delete canvas.requestPointerLock
  for(const end of [()=>canvas.onpointerleave({pointerType:'mouse'}),look.release]){
    pointer('down')
    await pointer('up')
    assert.equal(state.looking,true)
    end()
    assert.equal(state.looking,false)
  }
})
test('Losing focus while a lock request is pending cancels the request',async()=>{
  const {pointer,state,canvas,look}=fixture()
  let deny
  canvas.requestPointerLock=()=>new Promise((_,reject)=>{deny=reject})
  pointer('down')
  const result=pointer('up')
  look.release()
  deny(new Error('No focus'))
  await result
  assert.equal(state.looking,false)
})
