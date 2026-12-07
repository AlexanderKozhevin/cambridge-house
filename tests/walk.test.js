import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Walk, pose, floorAt } from '../src/walk.js'
const tour=JSON.parse(readFileSync('public/house/tour.json'))
const paths=JSON.parse(readFileSync('tests/routes.json'))
const world=new Walk(tour)
for(let f=0; f<2; ++f) {
  const curve=Array.from({length:17},(_,j)=>[4.105+.46*Math.cos(j*Math.PI/16),5.66+.46*Math.sin(j*Math.PI/16)])
  const path=[[4.565,(f ? 4.24 : 3.67)-.18],...curve,[3.645,4.08]]
  paths.push([f,path,f+1],[f+1,[...path].reverse(),f])
}
for (const [idx, [f, route, end=f]] of paths.entries()) {
  test('Walk '+(idx+1)+' · floor '+(f+1)+' → '+(end+1),()=>{
    const p={x:route[0][0],y:route[0][1],z:tour.levels[f]}
    assert.notEqual(world.height(p.x,p.y,p.z),null)
    for (const [x,y] of route.slice(1)) {
      world.move(p,x-p.x,y-p.y)
      assert.ok(Math.hypot(p.x-x,p.y-y)<.01,JSON.stringify({x,y,p}))
    }
    assert.equal(floorAt(p.z),end)
    assert.ok(Math.abs(p.z-tour.levels[end]) < .001)
  })
}
test('16 camera poses start in free space',()=>{
  assert.equal(tour.views.length,16)
  tour.views.forEach((v,i)=>{
    const p=pose(tour,i)
    assert.notEqual(world.height(p.x,p.y,p.z),null,v[0])
  })
})
test('A long frame cannot tunnel through partition walls',()=>{
  const p=pose(tour,1)
  world.move(p,-10,0)
  assert.ok(p.x>5.10)
  assert.equal(world.height(-5,2,0),null)
})
