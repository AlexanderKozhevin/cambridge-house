import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { unpack } from '../src/model.js'
const file=name=>readFileSync('public/house/'+name)
const meta=JSON.parse(file('model.json'))
test('All three levels contain the evaluated Blender mesh',async()=>{
  let triangles=0
  for (const [i,m] of meta.floors.entries()) {
    const data=await unpack(file('floor'+i+'.bin'),m)
    assert.equal(data.index.length,m.indices)
    assert.ok(data.index.every(n=>n<m.vertices))
    assert.ok(data.position.every(Number.isFinite))
    assert.ok(data.materialId.every(n=>n<meta.palette.length))
    assert.ok(data.lightUV.every(t=>t===-1||(t>=0&&t<=1)))
    let cursor=0
    for(const [,k,first,count,...box] of m.batches) {
      assert.equal(first,cursor)
      assert.equal(count%3,0)
      assert.ok(k>=-2 && k<=meta.maps)
      for(let j=first;j<first+count;j++){
        const id=data.index[j]
        for(let d=0;d<3;d++){
          const val=data.position[3*id+d]
          if(val<box[d]-.0002||val>box[3+d]+.0002)assert.fail('Point outside bounding box '+i+' '+val)
        }
      }
      cursor+=count
    }
    assert.equal(cursor,m.indices)
    triangles+=cursor/3
    for (const type of ['plan','light']) assert.equal(file(type+i+'.webp').toString('ascii',8,12),'WEBP')
  }
  assert.equal(triangles,566803)
  for(let i=0;i<meta.maps;i++)assert.equal(file('surface'+i+'.webp').toString('ascii',8,12),'WEBP')
})
