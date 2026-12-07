attribute vec2 lightUV;
attribute vec4 gi;
varying float vAO;
flat varying int vMat;
attribute float materialId;
uniform highp sampler2D palette;
varying vec3 vWorld, vNormal, vLight;
varying vec2 vUV, vChart;
flat varying vec4 vBase, vFinish;
void main() {
  vWorld = position;
  vNormal = normal;
  vUV = uv;
  vChart = lightUV;
  vLight = gi.rgb*gi.rgb*10.0;
  vAO = gi.w;
  int id = int(materialId+0.5);
  vMat = id;
  vBase = texelFetch(palette,ivec2(0,id),0);
  vFinish = texelFetch(palette,ivec2(1,id),0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
}
