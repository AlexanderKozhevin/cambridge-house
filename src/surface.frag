#include <tonemapping_pars_fragment>
varying float vAO;
flat varying int vMat;
uniform sampler2D albedo, atlas, reflection;
uniform mat4 mirrorMatrix;
uniform vec4 cut;
uniform bool isMirror;
varying vec3 vWorld, vNormal, vLight;
varying vec2 vUV, vChart;
flat varying vec4 vBase, vFinish;

float grain(vec3 p) {
  p = fract(p * vec3(0.1031,0.1030,0.0973));
  p += dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
void main() {
  if (dot(cut,vec4(vWorld,1.)) < 0.) discard;
  vec3 N=normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
  vec3 V=normalize(cameraPosition-vWorld);
  float edge=pow(1.-clamp(dot(N,V),0.,1.),4.);
  float rough=vBase.w, metal=vFinish.x, emission=vFinish.y, fabric=vFinish.w;
  vec3 base=vBase.rgb*texture2D(albedo,vUV).rgb;
  // Baked direct and bounced diffuse, from independent charts and corner samples.
  vec3 light=vLight;
  if(vChart.x>=0.) {
    vec3 probe=texture2D(atlas,vChart).rgb;
    light=probe*probe*10.;
  }
  float energy=dot(light,vec3(.23,.66,.11));
  light=mix(vec3(energy),light,.58)*vec3(.99,1.015,1.06);
  light=light*.82 + vec3(.192,.20,.22);
  // Preserve the shape of shallow pleats, lampshade ribs and the edges of rounded upholstery.
  if(vChart.x<0.) {
    float bounce=.75+.25*N.z-.12*N.x-.11*N.y;
    float contact=mix(.64,1.03,smoothstep(.0,.88,vAO));
    light=(light*.82+.225*bounce)*contact;
    if(fabric>0. && emission<.01) light=light*.76 + .31*bounce;
  }
  if(vMat==14) {
    float ripple=.42+.58*max(abs(N.x),abs(N.y));
    light=vec3(.6+.7*ripple+.24*energy)*(.78+.22*vAO);
    emission=.34;
  }
  if(vMat==19) {
    light=vec3(.72,.71,.69)*(.6+max(dot(N,normalize(vec3(-.6,-.2,.7))),0.));
    emission=1.21;
  }
  if(vMat==22) light=min(light,vec3(1.29))*.71;
  if(fabric>0.) {
    float fuzz=grain(floor(vWorld*310.))-.5;
    float fade=1.-smoothstep(.002,.009,length(fwidth(vWorld)));
    base*=1.+fuzz*.17*fade;
    base+=.07*edge;
  }
  vec3 R=reflect(-V,N);
  float soft=pow(max(0.,dot(R,normalize(vec3(-.77,-.37,.54)))),mix(75.,3.,rough));
  float ceiling=pow(max(R.z,0.),mix(45.,4.,rough));
  float rim=pow(max(0.,dot(R,normalize(vec3(.27,.04,.96)))),23.);
  vec3 env=vec3(.26+.33*R.z)+vec3(.96,.94,.87)*(soft*2.25+ceiling*.65+rim*1.28);
  vec3 fresnel=mix(vec3(.033),base,metal);
  vec3 spec=max(env,vec3(.04))*(fresnel+edge*.20)*pow(1.-rough,.85);
  vec3 color=base*(light*(1.-metal*.72)+emission)+spec;
  color=AgXToneMapping(color);
  color=clamp(pow(color,vec3(1.105))*1.075,0.,1.);
  color=mix(vec3(dot(color,vec3(.2126,.7152,.0722))),color,1.07);
  if(isMirror) {
    vec4 q=mirrorMatrix*vec4(vWorld,1.);
    vec2 st=q.xy/q.w*.5+.5;
    color=texture2D(reflection,st).rgb*vec3(.97,.962,.945)+vec3(.012);
  }
  gl_FragColor=vec4(max(color,vec3(0.)),vFinish.z);
  #include <colorspace_fragment>
}
