import { MeshoptDecoder } from 'meshoptimizer/decoder'

// The three files contain the original indexed triangles with 24-byte corner records.
// Meshopt is lossless on these records. Vertices in the building are spaced at 0.2 mm.
export async function unpack(bytes, meta) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const [data] = await Promise.all([new Response(stream).arrayBuffer(), MeshoptDecoder.ready])
  const { vertices: n, indices: count, vertexBytes } = meta
  const v = new Uint8Array(24*n), index = new Uint32Array(count)
  MeshoptDecoder.decodeVertexBuffer(v, n, 24, new Uint8Array(data,0,vertexBytes))
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), count, 4, new Uint8Array(data,vertexBytes))
  const s = new Int8Array(v.buffer), u = new Uint16Array(v.buffer)
  const position = new Float32Array(n*3), normal = new Int8Array(n*3), gi = new Uint8Array(n*4)
  const uv = new Float32Array(n*2), lightUV = new Float32Array(n*2), materialId = new Uint8Array(n)
  for (let i=0; i<n; ++i) {
    const a=i*12, b=i*24
    for (let j=0;j<3;++j) {
      const t=u[a+j]
      position[3*i+j] = t===0 ? (j===0 ? -29 : -34) : t===65535 ? (j===0 ? 36 : 35) : t/5000-2
      normal[3*i+j] = s[b+8+j]
      gi[4*i+j] = v[b+20+j]
    }
    gi[4*i+3]=v[b+23]
    materialId[i]=v[b+6]
    for (let j=0;j<2;++j) {
      uv[i*2+j]=u[a+6+j]/2048-2
      lightUV[i*2+j]=u[a+8+j]===65535 ? -1 : u[a+8+j]/65534
    }
  }
  return { position,normal,uv,lightUV,materialId,gi,index }
}
