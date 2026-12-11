/** GLSL ES 3.00 programs for the glyph field. Each draws one fullscreen triangle without vertex buffers. */
import { effectSource, type FieldEffect } from './field-effects';
import type { FieldScene } from './field-model';

/** The cell shader's `uScene` for each generated scene; 0 is a media source and 3 draws nothing. */
const SCENE_IDS: Record<FieldScene, number> = {
  none: 3, flow: 1, orb: 2, drift: 4, swell: 5, caustics: 6, contour: 7, aurora: 8, ripple: 9, halo: 10, interference: 11, mesh: 12, cascade: 13, constellation: 14, topographic: 15, ribbon: 16, zine: 17,
};
export const sceneId = (scene: FieldScene) => SCENE_IDS[scene] ?? 3;

export const FIELD_VERTEX = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

/** Velocity is stored in field heights per second; packed targets keep it in 8-bit channels. */
const FLUID_CODEC = (packed: boolean) => packed ? `
const float VSCALE=6.;
vec4 decodeFluid(vec4 t){return vec4((t.xy*2.-1.)*VSCALE,t.z,t.w);}
vec4 encodeFluid(vec4 v){return vec4(clamp(v.xy/VSCALE*.5+.5,0.,1.),clamp(v.z,0.,1.),1.);}` : `
vec4 decodeFluid(vec4 t){return t;}
vec4 encodeFluid(vec4 v){return vec4(v.xyz,1.);}`;

/** One pass: semi-Lagrangian advection, decay, then a capsule splat along the pointer segment. */
export const fieldFluidShader = (packed: boolean) => `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPrevious;
uniform vec2 uSize;
uniform float uAspect, uDt, uDecay, uEnergyDecay, uRadius, uSplat;
uniform vec2 uFrom, uTo, uForce;
out vec4 outColor;
${FLUID_CODEC(packed)}
float segment(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-8),0.,1.);return length(pa-ba*h);}
void main(){
  vec2 uv=gl_FragCoord.xy/uSize;
  vec4 here=decodeFluid(texture(uPrevious,uv));
  vec4 state=decodeFluid(texture(uPrevious,uv-uDt*here.xy*vec2(1./uAspect,1.)));
  state.xy*=exp(-uDt*uDecay);
  state.z*=exp(-uDt*uEnergyDecay);
  if(uSplat>.5){
    vec2 scale=vec2(uAspect,1.);
    float d=segment(uv*scale,uFrom*scale,uTo*scale);
    float g=exp(-d*d/(uRadius*uRadius));
    state.xy+=uForce*g;
    state.z=min(1.,state.z+g*min(1.,length(uForce)*.5+.08));
  }
  float speed=length(state.xy);
  if(speed>5.)state.xy*=5./speed;
  outColor=encodeFluid(state);
}`;

/**
 * The cell pass: one fragment per character cell. Samples the source (or the generated scene) once, applies the
 * tone, hover and pulse response, and writes the cell's ink with its glyph index (or dot tone) plus what lies under it.
 * Cell row 0 is the top row, so the composite reads it with texelFetch.
 */
const fieldCellShaderBase = (packed: boolean) => `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSource, uFluid;
uniform vec2 uResolution, uCell;
uniform float uCount, uBlend;
const float BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
uniform vec3 uRamp[6];
uniform float uRampCount;
// The gradient map: the tone run through the ramp's stops, evenly spaced, faintest first.
vec3 rampAt(float t){
  float x=clamp(t,0.,1.)*(uRampCount-1.);
  int i=int(min(floor(x),uRampCount-2.));
  vec3 a=uRamp[0],b=uRamp[1];
  for(int k=1;k<5;k++)if(k==i){a=uRamp[k];b=uRamp[k+1];}
  return mix(a,b,clamp(x-float(i),0.,1.));
}
uniform vec4 uSourceMap;
uniform int uScene;
uniform vec3 uInk, uHighlight;
uniform vec4 uBackground;
uniform float uBrightness, uContrast, uGamma, uInvert, uVignette, uSourceColor;
uniform float uRefraction, uGlow, uTime, uDrift, uFluidOn, uLod, uSaturation, uBackdrop, uShade, uHighlightAuto, uFluidMode;
uniform vec2 uFluidTexel;
uniform int uHoverMode;
uniform vec3 uLight;
uniform vec3 uTrail[12];
uniform float uLightRadius, uLightGain, uClock, uFlicker, uTrailAmount;
uniform sampler2D uTrailMap, uScope;
uniform float uScopeMode;
uniform vec2 uLevels;
// A moving source's levels, measured on the GPU (field-measure.ts), when uLevelsFromMap is set.
uniform sampler2D uLevelMap;
uniform float uLevelsFromMap;
// Shape sampling: each cell read in 3 by 5 parts and matched to the glyphs' own ink in those parts (see GlyphFieldOptions.sample).
uniform float uShapeOn, uShapeLod, uShapeTone, uShapeWindow, uShapeGate;
uniform sampler2D uShapes;
uniform int uMark;
uniform float uScale, uClearFeather, uClearShape, uOrder, uClearPointer;
// Text order by rows: each word's first glyph index and length, and how many words there are (0 reads the charset as one stream).
uniform vec2 uWords[8];
uniform float uWordCount;
uniform vec4 uClear;
uniform vec4 uPulse[4];
uniform sampler2D uTapMap;
uniform float uTapOn;
uniform sampler2D uDepthMap;
uniform float uDepthOn;
uniform sampler2D uClearMap;
uniform float uClearMapOn, uClearBend;
uniform vec2 uClearTexel;
uniform float uStoreTone;
layout(location=0) out vec4 outInk;
layout(location=1) out vec4 outUnder;
// The cell's light for bloom: its ink weighted by its tone, empty where the cell is blank. Only kept when bloom is on.
layout(location=2) out vec4 outGlow;
${FLUID_CODEC(packed)}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
vec3 generated(vec2 uv,float aspect){
  vec2 p=(uv-.5)*vec2(aspect,1.)*uScale;
  if(uScene==1){
    float t=uTime*.08;
    vec2 q=vec2(fbm(p*1.6+t),fbm(p*1.6-t+3.1));
    return vec3(smoothstep(.28,.86,fbm(p*1.8+q*1.6+vec2(t*.6,-t*.4))));
  }
  if(uScene==2){
    float r=.36,d=length(p),a=uTime*.25;
    vec3 l=normalize(vec3(cos(a)*.8,.55,sin(a)*.6+.6));
    if(d<r){
      vec3 n=normalize(vec3(p.x,-p.y,sqrt(r*r-d*d)));
      float diffuse=max(dot(n,l),0.),rim=pow(1.-n.z,2.5);
      float lon=atan(n.x,n.z)+uTime*.35,lat=asin(clamp(n.y,-1.,1.));
      float bands=.5+.25*sin(lat*14.)+.25*sin(lon*6.);
      return vec3(clamp(diffuse*.85+rim*.5+bands*.12,0.,1.));
    }
    return vec3(exp(-pow((d-r)*9.,2.))*.35);
  }
  if(uScene==4){
    // Drift: a few broad lobes that wander slowly. Built for halftone, where large soft shapes read best.
    float t=uTime*.045;
    vec2 q=p*1.15;
    vec2 w=vec2(fbm(q*.7+vec2(t,-t*.7)),fbm(q*.7+vec2(4.3-t*.8,t+1.7)));
    float n=fbm(q+w*1.3+vec2(t*.4,t*.25));
    return vec3(smoothstep(.36,.74,n));
  }
  if(uScene==5){
    // Swell: three crossing swells, the second bent by the first, so crests roll diagonally instead of pooling.
    float t=uTime;
    float s=sin((dot(p,vec2(.94,.33))/.95-t/9.)*6.2831853);
    float c=sin((dot(p,vec2(.6,-.8))/.58-t/13.)*6.2831853+s*.9);
    float k=sin((dot(p,vec2(-.29,.96))/.36+t/17.)*6.2831853);
    return vec3(smoothstep(.3,.9,.5+.5*(s*.5+c*.35+k*.15)));
  }
  // The kit's background scenes. Each starts a little way in, so a reduced-motion still is already composed.
  float t=uTime+40.,px=uCell.y/uResolution.y*uScale;
  if(uScene==6){
    // Caustics: light focused by a moving water surface. Two layers of warped sine waves drift against each other; each draws
    // smooth filaments along its zero line, about a character wide. Where they cross the light lifts a little, never to a blot.
    float tt=t*.12,a=0.,b=0.;
    for(int l=0;l<2;l++){
      float f=float(l),sc=5.4+f*2.4;
      vec2 q=(l==0?p:mat2(.8,-.6,.6,.8)*p)*sc;
      q+=vec2(sin(q.y*.45+tt*(1.+f*.3)),cos(q.x*.4-tt*(.8+f*.4)))*1.3;
      float v=sin(q.x+1.4*sin(q.y*.7+tt))+sin(q.y*1.1+1.2*sin(q.x*.8-tt*1.3))*.9;
      float wv=max(fwidth(v),1e-4);
      float line=(1.-smoothstep(.2,1.5,abs(v)/wv))*(l==0?.78:.62)+exp(-abs(v)/(wv*5.))*.16;
      if(l==0)a=line;else b=line;
    }
    float pulse=.85+.15*sin(tt*3.+p.x*1.7-p.y*1.1);
    float light=max(a,b)+.3*min(a,b);
    return vec3(clamp(light*light*pulse,0.,.78));
  }
  if(uScene==7){
    // Contour: a slow terrain read as survey lines about a character wide at any size; every fifth is an index line.
    float tt=t*.02;
    vec2 q=p*1.15+vec2(tt,-tt*.6);
    float h=noise(q)*.62+noise(q*2.07+3.1)*.27+noise(q*4.3-tt+7.)*.11;
    h+=.08*sin(tt*2.+p.x*.8);
    float k=h*13.,w=max(fwidth(k),1e-4),d=abs(fract(k+.5)-.5)/w;
    float major=mod(floor(k+.5),5.)<.5?1.:0.;
    return vec3((1.-smoothstep(.35,1.25-major*.25,d))*mix(.55,1.,major));
  }
  if(uScene==8){
    // Aurora: three curtains at different distances hang from the top. Far ones sit higher and dimmer; the nearest is tallest
    // and brightest. Each folds slowly and is brightest along its lower hem, fading upward. The rays are set per character
    // column, so the curtains read as vertical strokes at any stage size, from a small card to a phone.
    float tt=t*.05,a=0.,cw=uCell.x/uResolution.x;
    float col=floor(uv.x/cw+.5);
    for(int n=0;n<3;n++){
      float f=float(n),near=f/2.;
      float x=p.x*(1.3-near*.4)+f*3.7;
      float hem=-.28+near*.3+.16*sin(x*1.3+tt*(.9+f*.25)+f*2.)+.045*sin(x*3.4-tt*1.5+f);
      float d=hem-p.y;
      float body=d>0.?exp(-d/(.14+near*.26))*(.45+.55*exp(-d/.03)):exp(-d*d/.0002);
      float fold=.5+.5*sin(x*2.1+tt*.9+f*1.7+.7*sin(x*.8-tt*.6));
      float ray=mix(hash(vec2(col,f*7.1)),noise(vec2(col*.18+f*9.,tt*.7+f)),.55);
      float layer=clamp(body*(.1+.9*fold*fold)*(.2+.8*ray)*(.4+near*.6)*4.2,0.,1.);
      a=1.-(1.-a)*(1.-layer);
    }
    return vec3(smoothstep(.12,.9,a));
  }
  if(uScene==9){
    // Ripple: still water. Drops land here and there, each a few rings that widen and fade; the pointer drops its own.
    float tone=0.,g=.72;
    vec2 q=p/g,id=floor(q);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j),h=vec2(hash(c),hash(c+7.3));
      float period=5.+h.x*5.,age=fract(t*.3/period*4.+h.y);
      vec2 at=(c+.2+.6*h)*g;
      float d=length(p-at),r=age*.62;
      float rings=max(0.,cos((d-r)*34.))*exp(-pow((d-r)/.11,2.));
      tone+=rings*pow(1.-age,1.8)*smoothstep(0.,.06,age)*(.7+.3*h.x);
    }
    return vec3(clamp(tone*1.25,0.,1.));
  }
  if(uScene==10){
    // Halo: a slow breathing corona that frames the content, its rays turning seamlessly 360 degrees (no atan seam).
    vec2 r=vec2(min(.46,aspect*.4),min(.34,.36/max(aspect,.01)*.5+.2));
    vec2 e=p/r;
    float d=length(e),tt=t*.07,k=min(r.x,r.y);
    float breathe=1.+.04*sin(tt*3.1);
    vec2 dir=normalize(e+vec2(1e-5,0.));
    float c1=cos(tt),s1=sin(tt),c2=cos(-tt*1.35),s2=sin(-tt*1.35);
    vec2 d1=mat2(c1,-s1,s1,c1)*dir,d2=mat2(c2,-s2,s2,c2)*dir;
    float rays=.5+.5*noise(d1*2.4+vec2(3.1,1.7))*(.6+.4*noise(d2*5.2+vec2(7.3,4.9)));
    float s=(d-breathe)*k;
    float rim=exp(-pow(s/.03,2.));
    float corona=exp(-max(0.,s)/(.1+.08*rays))*smoothstep(-.04,.015,s)*rays*smoothstep(.36,.12,s);
    return vec3(clamp(rim*(.55+.45*rays)+corona*.85,0.,1.));
  }
  if(uScene==11){
    // Interference: two ring grids from slowly orbiting centres. Where they cross, broad moire bands open and close.
    float tt=t*.05;
    vec2 a=vec2(-.3+.12*sin(tt),.07*cos(tt*1.3)),b=vec2(.3+.1*cos(tt*.8),-.06*sin(tt*1.1));
    float f=6.2831853/max(px*4.6,.004);
    float m=cos(length(p-a)*f)+cos(length(p-b)*f);
    return vec3(smoothstep(.7,2.,m));
  }
  if(uScene==12){
    // Mesh: four soft lights on slow Lissajous paths, a gradient mesh written in characters.
    float tt=t*.07,m=0.;
    for(int n=0;n<4;n++){
      float f=float(n)*1.7;
      vec2 c=vec2(.66*sin(tt*(.7+f*.13)+f),.34*cos(tt*(.9-f*.07)+f*1.3));
      float s=.3+.07*sin(tt+f);
      m+=exp(-dot(p-c,p-c)/(s*s))*(.8-float(n)*.1);
    }
    return vec3(smoothstep(.06,1.1,m));
  }
  if(uScene==13){
    // Cascade: streaks fall in three depths. Far ones are frequent, faint, short and slow; near ones rare, long, bright and
    // quick. Each has a bright head and a tail that fades behind it, and a column can carry two streaks at once.
    float tone=0.,cw=uCell.x/uResolution.x,ch=uCell.y/uResolution.y;
    float col=floor(uv.x/cw+.5);
    for(int n=0;n<3;n++){
      float f=float(n);
      for(int k=0;k<2;k++){
        float seed=f*13.1+float(k)*41.7,h=hash(vec2(col,seed));
        if(h<1.-(.5-f*.15))continue;
        float speed=(.045+f*.07)*(.75+.5*hash(vec2(col,seed+2.)));
        float tail=.12+f*.16,y=fract(t*speed+hash(vec2(col,seed+5.)))*(1.+tail*2.)-tail;
        float d=y-uv.y;
        if(d<0.||d>tail)continue;
        float head=d<ch*1.2?1.:0.;
        tone=max(tone,max(head*(.55+f*.22),pow(1.-d/tail,1.7)*(.28+f*.3)));
      }
    }
    return vec3(clamp(tone,0.,1.));
  }
  if(uScene==14){
    // Constellation: points wander in their own cells; neighbours close enough are linked by fine lines. Each point is a
    // bright core in a soft halo, so it reads at card size as well as full width.
    float g=.23,tt=t*.18;
    vec2 q=p/g,id=floor(q);
    vec2 pts[9];
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j);
      float h=hash(c),k=hash(c+3.7);
      pts[(j+1)*3+i+1]=c+.5+.36*vec2(sin(tt*(.6+h)+h*6.28),cos(tt*(.5+k)+k*6.28));
    }
    float line=0.,star=0.,lw=max(px/g,.02);
    for(int n=0;n<9;n++){
      vec2 e=q-pts[n];
      float d2=dot(e,e),tw=.8+.2*sin(tt*3.+float(n)*1.7);
      star=max(star,max(exp(-d2/(lw*lw*1.6)),.38*exp(-d2/(lw*lw*7.)))*tw);
      for(int m=n+1;m<9;m++){
        vec2 a=pts[n],ba=pts[m]-a;
        float len=length(ba);
        if(len>1.35)continue;
        float hh=clamp(dot(q-a,ba)/dot(ba,ba),0.,1.);
        float d=length(q-a-ba*hh);
        line=max(line,(1.-smoothstep(lw*.3,lw*.75,d))*smoothstep(1.35,.6,len)*.72);
      }
    }
    return vec3(clamp(max(line,star),0.,1.));
  }
  if(uScene==15){
    // Topographic: domain-warped seismic elevation contours + heavier every-4th index isoline.
    float tt=t*.16;
    vec2 q=p*1.22;
    vec2 w=vec2(noise(q*.78+vec2(tt*.45,-tt*.32)+11.7),noise(q*.78+vec2(-tt*.35+7.1,tt*.42+11.7)))*.88;
    float elev=clamp(fbm(q+w)*1.24-.08,0.,1.);
    float band=elev*8.5,wb=max(fwidth(band),1e-4),dLine=abs(fract(band+.5)-.5)/wb;
    float contour=1.-smoothstep(.3,1.35,dLine);
    float idxBand=elev*2.125,wi=max(fwidth(idxBand),1e-4),dIdx=abs(fract(idxBand+.5)-.5)/wi;
    float indexLine=1.-smoothstep(.35,1.45,dIdx);
    float terrace=smoothstep(.26,.92,elev)*.22;
    return vec3(clamp(terrace+contour*.54+indexLine*.42,0.,1.));
  }
  if(uScene==16){
    // Ribbon: sweeping domain-warped silk ribbon folds with luminous crests and clean troughs.
    float tt=t*.22;
    vec2 q=p*1.12;
    vec2 w=vec2(fbm(q*.92+vec2(tt*.35,-tt*.22)+17.3),fbm(q*.92+vec2(-tt*.25+4.8,tt*.31+17.3)));
    float flow=q.x*1.48+q.y*.86+w.x*2.35+w.y*1.65-tt*.62;
    float fold=sin(flow*2.6)*.65+cos((q.x*.92-q.y*1.28+w.y*2.25)*2.2+tt*.48)*.35;
    float body=smoothstep(-.22,.76,fold)*.56;
    float crest=exp(-pow((fold-.62)/.18,2.))*.58;
    return vec3(clamp(body+crest,0.,1.));
  }
  if(uScene==17){
    // Zine: kinetic orbiting concentric ring grids with editorial 45-degree halftone moire.
    float tt=t*.30;
    vec2 ca=vec2(-.24+.16*cos(tt*.42+1.9),-.06+.16*sin(tt*.34+1.9));
    vec2 cb=vec2(.24+.18*sin(tt*.31+3.2),.06+.16*cos(tt*.39+2.5));
    float dA=length(p-ca),dB=length(p-cb);
    float rA=.5+.5*cos(dA*19.-tt*1.5),rB=.5+.5*cos(dB*16.+tt*1.2);
    float moire=abs(rA-rB);
    float carrier=(rA*.55+rB*.45)*.45+moire*.64;
    float c45=.70710678;
    vec2 rp=mat2(c45,-c45,c45,c45)*p;
    float screen=.88+.12*cos(rp.x*36.)*cos(rp.y*36.);
    float env=smoothstep(1.35,.22,min(dA,dB));
    return vec3(clamp(smoothstep(.16,.92,carrier*screen)*(.38+.62*env),0.,1.));
  }
  return vec3(0.);
}
// The source's brightness to the field's tone: levels, contrast and brightness, gamma, invert.
float transfer(float tone){
  vec2 levels=uLevelsFromMap>.5?texelFetch(uLevelMap,ivec2(0),0).rg:uLevels;
  tone=clamp((tone-levels.x)/max(levels.y-levels.x,.01),0.,1.);
  tone=clamp((tone-.5)*uContrast+.5+uBrightness,0.,1.);
  tone=pow(tone,1./uGamma);
  return uInvert>.5?1.-tone:tone;
}
// Hover scope: 1 where the pointer response may act. The map holds the source's soft subject coverage in alpha.
float hoverScope(vec2 uv){
  if(uScopeMode<.5||uScene!=0)return 1.;
  vec2 s=uv*uSourceMap.xy+uSourceMap.zw;
  vec4 scope=texture(uScope,clamp(s,0.,1.));
  // Red set: a source with no subject to key (measured on the GPU), where every scope acts everywhere.
  if(scope.r>.5)return 1.;
  float c=(s.x<0.||s.y<0.||s.x>1.||s.y>1.)?0.:scope.a;
  return uScopeMode<1.5?c:1.-c;
}
vec4 depthAt(vec2 p){
  if(uDepthOn<.5)return vec4(.5,.5,.5,1.);
  vec2 s=p*uSourceMap.xy+uSourceMap.zw;
  if(s.x<0.||s.y<0.||s.x>1.||s.y>1.)return vec4(0.,.5,.5,0.);
  return texture(uDepthMap,clamp(s,0.,1.));
}
void main(){
  vec2 cell=floor(gl_FragCoord.xy);
  vec2 uv=(cell+.5)*uCell/uResolution;
  float aspect=uResolution.x/uResolution.y;
  vec4 dCell=depthAt(uv);
  float depth=dCell.r,subject=dCell.a;
  vec2 dNormXY=dCell.gb*2.-1.;
  vec3 normal=normalize(vec3(dNormXY,sqrt(max(.06,1.-dot(dNormXY,dNormXY)))));
  float hs=hoverScope(uv);
  vec4 fluid=vec4(0.);
  // lift: signed tone change. The solver's flow brightens one side of each eddy and opens the other into gaps.
  float lift=0.,wake=0.,bend=1.,swirl=0.,speed=0.;
  if(uFluidOn>.5){
    vec4 raw=texture(uFluid,vec2(uv.x,1.-uv.y));
    if(uFluidMode>.5){
      vec2 v=raw.xy*uFluidTexel*vec2(aspect,1.)*hs;
      fluid=vec4(v,0.,1.);
      swirl=clamp(dot(v,vec2(.4,.65))*uGlow*.32,-.65,.65);
      speed=clamp(length(v)*uGlow*.055,0.,.38);
      bend=.4;
    } else {
      fluid=decodeFluid(raw);
      fluid.xyz*=hs;
      wake=clamp(fluid.z*uGlow,0.,1.);
      lift=wake*.55;
    }
  }
  vec2 drift=uDrift*.006*vec2(sin(uv.y*5.3+uTime*.6),cos(uv.x*4.1-uTime*.5));
  vec2 sampleAt=uv-vec2(fluid.x/aspect,-fluid.y)*uRefraction*bend+drift;
  float keep=0.;
  if(uClearMapOn>0.){
    // Text-shaped clear map: quiet right behind the content, and the field leans away from its edges so it flows round them.
    keep=texture(uClearMap,uv).r;
    vec2 t=uClearTexel*1.5;
    vec2 g=vec2(texture(uClearMap,uv+vec2(t.x,0.)).r-texture(uClearMap,uv-vec2(t.x,0.)).r,texture(uClearMap,uv+vec2(0.,t.y)).r-texture(uClearMap,uv-vec2(0.,t.y)).r);
    sampleAt+=g*vec2(1./aspect,1.)*uClearBend;
  }
  float spot=0.;
  float ptrPlane=1.;
  if(uDepthOn>.5&&uLight.z>.005){
    vec4 ptrD=depthAt(uLight.xy);
    float dGap=abs(depth-ptrD.r);
    float sGap=abs(subject-ptrD.a);
    ptrPlane=mix(.28,1.,exp(-dGap*3.4)*(.45+.55*(1.-sGap)));
  }
  if(uHoverMode==4||uHoverMode==5){
    vec2 d=(uv-uLight.xy)*vec2(aspect,1.);
    float q2=dot(d,d)/(uLightRadius*uLightRadius*2.2);
    // Loupe: flat-topped zoom with a soft rim. Reveal: a soft spot in the source's colours.
    if(uHoverMode==4) sampleAt-=(uv-uLight.xy)*exp(-q2*q2)*.45*uLight.z*min(1.,uLightGain*1.6)*hs*ptrPlane;
    else spot=exp(-q2*1.6)*uLight.z*min(1.,uLightGain*1.6)*hs*ptrPlane;
  }
  vec3 rgb,glow=vec3(0.);
  float sub[15];float subMean=-1.,subLo=0.,subHi=0.;
  if(uScene==0){
    vec2 s=sampleAt*uSourceMap.xy+uSourceMap.zw;
    bool inside=!(s.x<0.||s.y<0.||s.x>1.||s.y>1.);
    rgb=inside?textureLod(uSource,s,uLod).rgb:vec3(0.);
    if(uShapeOn>.5){
      vec2 cu=uCell/uResolution;
      subMean=0.;subLo=1.;subHi=0.;
      for(int j=0;j<5;j++)for(int i=0;i<3;i++){
        vec2 o=(vec2((float(i)+.5)/3.,(float(j)+.5)/5.)-.5)*cu,ss=(sampleAt+o)*uSourceMap.xy+uSourceMap.zw;
        float v=(ss.x<0.||ss.y<0.||ss.x>1.||ss.y>1.)?transfer(0.):transfer(dot(textureLod(uSource,ss,uShapeLod).rgb,vec3(.2126,.7152,.0722)));
        sub[j*3+i]=v;subMean+=v;subLo=min(subLo,v);subHi=max(subHi,v);
      }
      subMean/=15.;
    }
    if(uBackdrop>0.){
      vec2 b=(uv-vec2(fluid.x/aspect,-fluid.y)*uRefraction*bend*.5)*uSourceMap.xy+uSourceMap.zw;
      glow=(b.x<0.||b.y<0.||b.x>1.||b.y>1.)?vec3(0.):textureLod(uSource,b,uLod+3.).rgb*uBackdrop;
    }
  } else rgb=generated(sampleAt,aspect);
  float tone=transfer(dot(rgb,vec3(.2126,.7152,.0722)));
  // Shape sampling takes its tone from its parts, so the character's ink matches the cell's.
  if(subMean>=0.)tone=subMean;
  float flick=0.,trailFold=0.;
  // Reveal: under the spot the characters take the source's own colour and a little more ink.
  if(spot>0.)lift=spot*.22;
  if(uHoverMode==2){
    // Lantern: a soft light and its fading tail lift the characters they pass. With depth enabled, relights 3D surface normals & depth plane!
    vec2 ap=vec2(aspect,1.),d=(uv-uLight.xy)*ap;
    float r2=uLightRadius*uLightRadius,glowL=uLight.z*exp(-dot(d,d)/r2);
    for(int i=0;i<12;i++){vec2 e=(uv-uTrail[i].xy)*ap;glowL+=uTrail[i].z*exp(-dot(e,e)/(r2*.55));}
    glowL=min(glowL,1.)*hs*ptrPlane;
    float normRelight=1.;
    if(uDepthOn>.5){
      vec3 lDir=normalize(vec3(-d*1.8,.55+(depth-.5)*.45));
      float ndl=max(dot(normal,lDir),0.);
      float fres=pow(1.-clamp(normal.z,0.,1.),1.8)*subject;
      normRelight=.52+.72*ndl+.38*fres;
    }
    float grain=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    lift=glowL*uLightGain*normRelight*(.7+.6*grain);
    wake=glowL*.4*normRelight;
    // A few letters at the light's rim step up the ramp and back, as if being retyped.
    flick=uFlicker*step(.9,fract(grain*13.7+floor(uClock*7.+grain*5.)*.37))*glowL*(1.-glowL)*4.;
  }
  if(uHoverMode==3){
    // Trail: the studio's ink field, as a 16-bit density. Sparse marks fill in, dense marks open up.
    vec4 ink=texture(uTrailMap,uv);
    float density=(ink.r*65280.+ink.g*255.)/65535.*uTrailAmount;
    float t=clamp(density/.38,0.,1.);
    trailFold=t*t*(3.-2.*t)*hs;
  }
  if(uFluidMode>.5&&uHoverMode==1){
    // Dark ground: any motion lights the characters. Lit ground: the flow lights one side of each eddy and opens the other.
    // A little cell-to-cell grain keeps the lit area a shimmer of letters rather than a solid block.
    float grain=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    lift=mix(abs(swirl)*.5+speed,swirl+speed*.35,smoothstep(.12,.55,tone))*(.65+.7*grain);
    wake=clamp(lift*1.6,0.,1.);
  }
  // The resting tone, before the pointer's response: a clear zone may quiet the one and keep part of the other.
  float calm=tone;
  tone=clamp(tone+lift,0.,1.);
  tone+=(1.-2.*tone)*trailFold;
  float hoverWake=clamp(max(wake,max(0.,tone-calm)),0.,1.);
  // Pulses: rings sent by the interface (field.pulse()), or 3D geodesic depth-plane shockwaves when depth is active!
  for(int i=0;i<4;i++){
    if(uPulse[i].w<=0.)continue;
    vec2 pVec=(uv-uPulse[i].xy)*vec2(aspect,1.);
    float dist2d=length(pVec);
    float dist=dist2d;
    float crestBoost=1.;
    if(uDepthOn>.5){
      vec4 pD=depthAt(uPulse[i].xy);
      // True 3D geodesic relief distance: hugs clicked subject & depth plane FIRST before spilling across depth cliffs!
      dist=dist2d*.46+abs(depth-pD.r)*1.42+abs(subject-pD.a)*.68;
      vec3 pDir=normalize(vec3(-pVec*1.6,.52+(depth-pD.r)*.5));
      float ndl=max(dot(normal,pDir),0.);
      float fres=pow(1.-clamp(normal.z,0.,1.),1.8)*subject;
      crestBoost=.65+.55*ndl+.45*fres;
    }
    float front=uPulse[i].z*.95;
    float ring=exp(-pow((dist-front)/(uDepthOn>.5?.085:.1),2.))*uPulse[i].w*exp(-uPulse[i].z*.85)*crestBoost;
    tone=clamp(tone+ring*.85,0.,1.);
  }
  if(uTapOn>0.){
    // A surface tap: a signed lift (16 bits) and a glint, worked out on the CPU over the photo's own medium.
    vec4 tap=texture(uTapMap,uv);
    float lift=(tap.r*65280.+tap.g*255.)/65535.*2.-1.;
    tone=clamp(tone+(lift*1.25+tap.b)*uTapOn,0.,1.);
  }
  float rawTone=tone;
  tone*=1.-uVignette*smoothstep(.35,1.05,length((uv-.5)*vec2(min(aspect,1.8),1.)*2.));
  if(uClearMapOn>0.)tone*=1.-uClearMapOn*smoothstep(0.,1.,keep);
  if(uClear.z>0.){
    // Clear zone: the field fades out around content so text above it stays readable.
    vec2 half_=uClear.zw*.5*vec2(aspect,1.),q=(uv-uClear.xy-uClear.zw*.5)*vec2(aspect,1.);
    float dz;
    if(uClearShape>.5){vec2 e=abs(q)-half_;dz=length(max(e,0.))+min(max(e.x,e.y),0.);}
    else dz=(length(q/max(half_,vec2(1e-4)))-1.)*min(half_.x,half_.y);
    float keepZone=smoothstep(0.,uClearFeather,dz);
    tone=calm*keepZone+(tone-calm)*mix(keepZone,1.,uClearPointer);
  }
  // Blend: a shade between two characters takes the upper one in the share of cells a 4x4 Bayer pattern gives it.
  float level=tone*(uCount-1.),upper=fract(level)>=.5?1.:0.;
  if(uBlend>.5&&tone>.02&&tone<.98){
    ivec2 q=ivec2(mod(gl_FragCoord.xy,4.));
    upper=fract(level)>(BAYER[q.y*4+q.x]+.5)/16.?1.:0.;
  }
  if(subMean>=0.&&uOrder<.5&&tone>.008){
    // Shape: among the characters near the cell's tone, the one whose ink in each part best matches the cell's parts after the
    // hovers' lift. Each glyph's ink is scaled to its place on the ramp, so shape decides among glyphs and the ramp keeps the tone.
    float n=uCount-1.,d=tone-subMean,best=1e9,c0=floor(tone*n+.5);
    upper=0.;
    level=c0;
    // A cell without an edge in it keeps the character its tone gives: shape only decides where there is shape to follow.
    if(subHi-subLo>=uShapeGate){
      float subP[15], peakC=1e-4;
      for(int i=0;i<15;i++){float v=clamp(sub[i]+d,0.,1.);subP[i]=v;peakC=max(peakC,v);}
      for(int i=0;i<15;i++)subP[i]=pow(subP[i]/peakC,1.4);
      for(int k=-6;k<=6;k++){
        float g=c0+float(k);
        if(abs(float(k))>uShapeWindow||g<1.||g>n)continue;
        float r=g/n,invPeak=1./max(texelFetch(uShapes,ivec2(15,int(g)),0).r,.004),e=0.;
        for(int i=0;i<15;i++){float q=subP[i]-texelFetch(uShapes,ivec2(i,int(g)),0).r*invPeak;e+=q*q;}
        e=e/15.+uShapeTone*(tone-r)*(tone-r);
        if(e<best){best=e;level=g;}
      }
    }
  }
  float index=min(uCount-1.,floor(level)+upper+(flick>.5&&tone>.02?1.:0.));
  if(uOrder>1.5){
    // Scatter order: each cell keeps one character picked from the charset by a hash of its place, and the tone sets how
    // strongly it shows rather than which character it is, so a field of letters brightens and fades like a lit screen.
    index=tone>.008?1.+min(uCount-2.,floor(hash(cell*.731+vec2(19.17,3.71))*(uCount-1.))):0.;
  } else if(uOrder>.5){
    // Text order: the charset after its blank is read in sequence along each row, each row a few letters on, so words stay
    // legible. Every letter is there; the tone sets how strongly it shows, so the words fade out toward the field's quiet edges.
    float n=max(1.,uCount-1.);
    index=tone>.015?1.+mod(cell.x+cell.y*(floor(n*.38)+1.),n):0.;
    if(uWordCount>.5&&tone>.015){
      // One word a row, repeated with a space between, rows taking the words in turn and each a few letters along.
      int k=int(mod(cell.y,uWordCount));
      vec2 word=uWords[0];
      for(int i=1;i<8;i++)if(i==k)word=uWords[i];
      float at=mod(cell.x+cell.y*3.,word.y+1.);
      index=at<word.y?word.x+at:0.;
    }
  }
  vec3 hue=rgb/max(max(rgb.r,rgb.g),max(rgb.b,.03));
  hue=mix(vec3(dot(hue,vec3(.2126,.7152,.0722))),hue,uSaturation);
  vec3 base=uRampCount>1.5?rampAt(tone):uInk;
  vec3 ink=mix(base*mix(1.,.3+.7*tone,uRampCount>1.5?0.:uShade),clamp(hue*(.38+.62*tone),0.,1.),uSourceColor);
  // Scatter, text and inlay carry the tone in the ink's strength, which the pixel pass reads back as opacity or tile shade.
  if(uOrder>1.5||(uOrder>.5&&uMark==0)||uMark==17)ink=mix(base,hue,uSourceColor)*tone;
  vec3 lifted=uHighlightAuto>.5?ink/max(max(ink.r,ink.g),max(ink.b,.06)):uHighlight;
  ink=mix(ink,lifted,wake*.7);
  if(spot>0.)ink=mix(ink,clamp(rgb/max(max(rgb.r,rgb.g),max(rgb.b,.08))*(.45+.55*tone),0.,1.),spot);
  float underAlpha=max(uBackground.a,min(1.,max(glow.r,max(glow.g,glow.b))));
  vec3 under=min(uBackground.rgb*uBackground.a+glow,vec3(underAlpha));
  // Glyphs keep their atlas index, exact in 8 bits; the other marks keep the tone, and empty where the charset is blank.
  outInk=vec4(ink,uMark==0||uMark==17?index/255.:uMark==1?(tone>.003?tone:0.):index>0.?max(tone,1./255.):0.);
  outUnder=uStoreTone>.5?vec4(tone,rawTone,hoverWake,1.):vec4(under,underAlpha);
  // Highlights carry most of the light, as a lens blooms: the tone squared, so mid tones glow a little and shadows not at all.
  float lit=outInk.a>0.?tone*tone:0.;
  outGlow=vec4(ink*lit,lit);
}`;

/**
 * The cell pass. Without effects it is the field's own program, unchanged; with them, their GLSL is spliced in at two points:
 * `displace` blocks just before the source is sampled, `shade` blocks after the hovers and before clear zones and vignette.
 */
export const fieldCellShader = (packed: boolean, effects: readonly FieldEffect[] = []) => {
  const base = fieldCellShaderBase(packed);
  const fx = effectSource(effects);
  if (!fx) return base;
  const splice = (code: string, anchor: string, insert: string, before = false) => {
    const at = code.indexOf(anchor);
    if (at < 0 || code.indexOf(anchor, at + 1) >= 0) throw new Error(`The cell pass lost its effect anchor: ${anchor}`);
    return before ? code.slice(0, at) + insert + code.slice(at) : code.slice(0, at + anchor.length) + insert + code.slice(at + anchor.length);
  };
  let code = splice(base, 'void main(){', `${fx.declarations}\n`, true);
  code = splice(code, 'float aspect=uResolution.x/uResolution.y;', '\n  vec2 pointer=uFxPointer.xy;float pointerOn=uFxPointer.z,motion=uFxPointer.w,time=uFxTime;\n  vec2 cellUv=uCell/uResolution,velocity=uFxMotion.xy;float pointerSpeed=length(velocity),pressed=uFxMotion.z;int tapCount=int(uFxMotion.w+.5);\n  vec3 fxInk=vec3(0.);float fxInkAmount=0.,fxGlyph=0.;');
  code = splice(code, '+drift;\n', `${fx.displace}\n`);
  code = splice(code, '  tone*=1.-uVignette*', `${fx.shade}\n  tone=clamp(tone,0.,1.);\n`, true);
  code = splice(code, "+(flick>.5&&tone>.02?1.:0.));", '\n  if(tone>.008)index=clamp(index+floor(fxGlyph+.5),tone>.008?1.:0.,uCount-1.);');
  code = splice(code, 'ink=mix(ink,lifted,wake*.7);', '\n  ink=mix(ink,clamp(fxInk,0.,1.),clamp(fxInkAmount,0.,1.));');
  return code;
};

/**
 * The pixel pass: reads its cell and draws the glyph texel for texel from the atlas, the halftone dot, or one of the Studio's
 * tile and print marks (see FIELD_MARKS). Each mark is one branch on a uniform, drawn from the cell's tone and colour alone.
 */
export const FIELD_COMPOSITE = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uAtlas, uCells, uUnder;
uniform vec2 uResolution, uCell, uPitch;
uniform float uColumns, uDotScale, uSourceColor;
uniform vec2 uDir;
uniform int uMark;
uniform int uSurface;
uniform vec2 uSurfaceInfo;
// Inlay accents: share of tiles, letter shuffle span, a seed that steps a few times a second, charset length.
uniform vec4 uInlay;
// Line marks: pitch in cell heights, weight, the share of cells that sparkle.
uniform vec4 uLine;
uniform vec4 uFade;
// Finishing passes: bloom amount and radius in cells, scanlines, grain; chromatic split, curvature, time, rows per scanline pair.
uniform vec4 uPost, uPost2;
// Vignette, glitch, dust, tint amount; the tint's colour and blend (0 colour, 1 multiply, 2 screen, 3 overlay).
uniform vec4 uPost3, uTint;
uniform sampler2D uGlow, uBlueNoise;
out vec4 outColor;
// Exact 64-level 8x8 ordered Bayer threshold (bit-interleave recurrence, zero texture overhead) and Jimenez Interleaved Gradient Noise (pattern-free blue-noise spectrum).
float bayer8(ivec2 p){
  int x=p.x&7,y=p.y&7;
  int q0=(((x&1)^(y&1))<<1)|(y&1);
  int q1=((((x>>1)&1)^((y>>1)&1))<<1)|((y>>1)&1);
  int q2=((((x>>2)&1)^((y>>2)&1))<<1)|((y>>2)&1);
  return (float((q0<<4)|(q1<<2)|q2)+.5)/64.;
}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
uint pcg(uint v){
  uint s=v*747796405u+2891336453u;
  uint w=((s>>((s>>28u)+4u))^s)*277803737u;
  return (w>>22u)^w;
}
float randU(uvec2 p,uint seed){return float(pcg(p.x^pcg(p.y^pcg(seed))))*(1./4294967295.);}
// 24fps monochrome silver-halide film grain at native Retina + CSS pixels (matches thermal camera darkroom craft).
vec3 surfThermalGrain(vec3 col,vec2 fc,float dpr,float timeSec,float strength){
  uvec2 px=uvec2(fc),cssPx=uvec2(fc/max(1.,dpr));
  uint fr=uint(floor(timeSec*24.))+29u;
  float fine=(randU(px,fr)+randU(px,fr+1013u))-1.;
  float tooth=(randU(cssPx,fr+2027u)+randU(cssPx,fr+3041u))-1.;
  float mono=fine*.58+tooth*.42;
  return clamp(col+vec3(mono*strength),0.,1.);
}
uniform vec3 uRamp[6];
uniform float uRampCount;
// The gradient map: the tone run through the ramp's stops, evenly spaced, faintest first.
vec3 rampAt(float t){
  float x=clamp(t,0.,1.)*(uRampCount-1.);
  int i=int(min(floor(x),uRampCount-2.));
  vec3 a=uRamp[0],b=uRamp[1];
  for(int k=1;k<5;k++)if(k==i){a=uRamp[k];b=uRamp[k+1];}
  return mix(a,b,clamp(x-float(i),0.,1.));
}
vec3 rampQuant(float t,float th){
  float x=clamp(t,0.,1.)*(uRampCount-1.);
  int i=int(min(floor(x),uRampCount-2.));
  int pick=fract(x)>th?min(int(uRampCount)-1,i+1):i;
  vec3 col=uRamp[0];
  for(int k=1;k<6;k++)if(k==pick)col=uRamp[k];
  return col;
}
// The Studio's print defaults: roughness .35, seed 7, registration .2 and its coral second ink. The screen angle is uDir (-35deg).
const float ROUGH=.35,SEED=7.;
const vec3 SECOND=vec3(.925,.404,.322);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
/*__SURFACE_DECLS__*/
// Coverage of a signed distance given in device pixels.
float cover(float d){return clamp(.5-d,0.,1.);}
float box(vec2 p,vec2 lo,vec2 hi){vec2 a=clamp(p-lo,0.,1.)*clamp(hi-p,0.,1.);return a.x*a.y;}
float disc(vec2 p,vec2 c,float r){return r>.05?cover(length(p-c)-r):0.;}
float ellipse(vec2 p,vec2 c,vec2 r,float a){vec2 d=p-c;d=vec2(cos(a)*d.x+sin(a)*d.y,-sin(a)*d.x+cos(a)*d.y);float k=length(d/r);return cover((k-1.)*min(r.x,r.y));}
// World-anchored parallel cuts across direction d: period and width in cell heights, so lines run on from cell to cell.
float cuts(vec2 w,vec2 d,float period,float width,float px){
  if(width<=0.)return 0.;
  float proj=dot(vec2(-d.y,d.x),w);
  return cover((abs(fract(proj/period+.5)-.5)*period-width*.5)*px);
}
// Lays an ink over what is already down, multiplying where they overlap, as transparent inks do on paper.
void lay(inout vec3 rgb,inout float a,vec3 c,float k){
  float next=a+k*(1.-a);
  rgb=next>0.?(rgb*a*(1.-k)+mix(c,rgb*c,a)*k)/next:c;
  a=next;
}
vec4 drawAt(vec2 frag){
  vec2 DIR=uDir;
  // The pitch is the atlas cell, or a fractional one under cellFit 'fill', where each glyph sits centred in its stretched cell.
  vec2 cell=floor(frag/uPitch);
  vec4 ink=texelFetch(uCells,ivec2(cell),0),under=texelFetch(uUnder,ivec2(cell),0);
  vec2 local=frag-cell*uPitch;
  float coverage;
  vec3 rgb=ink.rgb;
  // Scatter and inlay: the cell's strength, read back from its ink, and the ink itself at full strength.
  float strength=1.;
  if(uFade.w>.5){
    float top=max(rgb.r,max(rgb.g,rgb.b));
    strength=uSourceColor>.5?top:clamp(top/max(max(uFade.r,max(uFade.g,uFade.b)),.004),0.,1.);
    rgb=uSourceColor>.5?rgb/max(top,.004):uFade.rgb;
  }
  if(uMark==0||uMark==17){
    float index=floor(ink.a*255.+.5);
    // Inlay shuffle: every tiled cell takes a letter from the upper charset, traded for a neighbour a few times a second, so a
    // tiled body flickers through its letters rather than banding by tone; the tile's shade still carries the tone.
    float hs=hash(cell*.917+uInlay.z*1.37);
    if(uMark==17&&uInlay.y>0.&&index>0.&&(index>=uInlay.w*.62||strength>=.2))index=clamp(max(index,ceil(uInlay.w*.62)+1.)+floor((hs-.5)*(2.*uInlay.y+1.)),ceil(uInlay.w*.62),uInlay.w-1.);
    ivec2 tile=ivec2(int(mod(index,uColumns)),int(floor(index/uColumns)));
    vec2 texel=floor(local-floor((uPitch-uCell)*.5));
    coverage=all(greaterThanEqual(texel,vec2(0.)))&&all(lessThan(texel,uCell))?texelFetch(uAtlas,tile*ivec2(uCell)+ivec2(texel),0).a:0.;
    if(uMark==17){
      // Inlay: a gapped tile in the ink, lighter the denser the cell, with its character set into it in a darker shade. Faint
      // cells keep only the character, so a shape's edge frays into specks; empty cells show a hairline grid.
      vec2 p=local+.5;
      float gap=max(1.,floor(min(uPitch.x,uPitch.y)*.08+.5));
      float plate=index>0.?smoothstep(.2,.32,strength)*box(p,vec2(0.),uPitch-gap):0.;
      // Tile and letter are the ink at two strengths over whatever ground lies below, so the inlay reads on light and dark pages:
      // the tile strengthens with the tone and the letter is cut back toward the ground.
      float face=(.18+.8*smoothstep(.05,.8,strength))*plate;
      // With shuffle on, tiles also vary a little in shade, as worn inlay does.
      if(uInlay.y>0.)face*=.8+.34*hs;
      float speck=coverage*min(1.,strength*6.)*(1.-plate);
      float grid=index>0.?0.:(1.-box(p,vec2(0.),uPitch-1.))*.035;
      float a=mix(face,face*.22,coverage*plate)+speck;
      // Accents: a few lit tiles carry a coloured letter, a tinted tile or a white glint, picked afresh with the seed.
      float ha=hash(cell*1.31+uInlay.z*.71+vec2(7.3,1.9));
      if(plate>0.&&ha<uInlay.x){
        float pick=hash(cell+uInlay.z*2.11+vec2(3.1,8.7));
        vec3 hue=pick<.16?vec3(.86,.27,.27):pick<.3?vec3(.92,.55,.2):pick<.42?vec3(.9,.78,.25):pick<.58?vec3(.35,.72,.38):pick<.72?vec3(.3,.72,.8):pick<.84?vec3(.32,.42,.92):vec3(.66,.42,.86);
        float kind=ha/uInlay.x;
        if(kind<.55){float k=coverage*plate;rgb=mix(rgb,hue,k);a=mix(a,1.,k);}
        else if(kind<.88){rgb=mix(rgb,hue,.55);}
        else{float k=coverage*plate;rgb=mix(rgb,vec3(1.),1.-k);a=mix(max(a,.96),face*.3,k);}
      }
      coverage=a>0.?a:grid;
    } else coverage*=strength;
  } else if(uMark==1){
    // Halftone: dot area follows tone, so midtones read true; edges are antialiased to one device pixel.
    float r=sqrt(ink.a)*min(uPitch.x,uPitch.y)*.5*uDotScale;
    coverage=ink.a>.003?clamp(r-length(local-uPitch*.5)+.5,0.,1.):0.;
  } else if(ink.a<=0.){
    coverage=0.;
  } else {
    float tone=ink.a,side=min(uPitch.x,uPitch.y);
    vec2 q=local/uPitch,c=uPitch*.5,p=local+.5;
    // Tiles fade with the tone in one ink, as the Studio's do; in source colour the colour already carries it.
    float fade=uSourceColor>.5?1.:tone,gap=max(.5,uPitch.x*.06),grain=hash(cell+SEED);
    vec2 w=(cell+q)*uPitch/uPitch.y;
    if(uMark==2)coverage=fade;
    else if(uMark==3)coverage=box(p,vec2(0.),uPitch-gap)*fade;
    else if(uMark==4){
      // Lego: a gapped brick, lit from above, with a raised stud ringed by its shadow.
      coverage=box(p,vec2(0.),uPitch-gap)*fade;
      rgb*=1.06-.14*q.y;
      float r=side*.28,d=length(local-c)-r,lit=clamp(dot(c-local,vec2(.6,.8))/r,-1.,1.);
      rgb=mix(rgb,mix(rgb,vec3(1.),.2+.12*lit),cover(d));
      rgb=mix(rgb,rgb*.72,cover(abs(d)-max(.5,side*.04)));
    } else if(uMark==5){
      // Voxel: an isometric cube; top, left and right faces at full, .72 and .42 strength.
      float h=.5*abs(q.x-.5);
      coverage=cover(-min(q.y-h,1.-h-q.y)*uPitch.y)*cover(-min(q.x,1.-q.x)*uPitch.x);
      coverage*=mix(q.x<.5?.72:.42,1.,cover((q.y-(.5-h))*uPitch.y))*fade;
    } else if(uMark==6){
      // Disco: a gapped mirror tile, its upper facet catching light and its lower in shade.
      coverage=box(p,vec2(0.),uPitch-gap)*fade;
      rgb=q.y<.35?mix(rgb,vec3(1.),.1+grain*.25):q.y>.65?rgb*.75:rgb;
    } else if(uMark==18){
      // Tick: a printed glow. A smooth wash carries the light; over it every cell holds one short upright tick whose strength
      // steps through four levels by a 64-level 8x8 ordered Bayer threshold, so mid tones read as a silky printed screen that melts into the core.
      float th=bayer8(ivec2(cell));
      float tw=max(1.,floor(uPitch.x*.28+.5)),tl=max(2.,floor(uPitch.y*.46+.5));
      vec2 lo=floor(c-vec2(tw,tl)*.5);
      float bar=box(p,lo,lo+vec2(tw,tl));
      float lvl=clamp(floor(tone*4.+th)/4.,0.,1.);
      float melt=1.-smoothstep(.7,.96,tone);
      float at=bar*melt*(.42+.58*lvl);
      bool ramped=uRampCount>1.5&&uSourceColor<.5;
      float aw=ramped?pow(smoothstep(.08,.88,tone),1.4):tone*tone*.92;
      vec3 W=ramped?rampAt(tone):rgb,T=ramped?rampAt(min(1.,lvl+.38)):rgb;
      float a=at+aw*(1.-at);
      rgb=a>0.?(T*at+W*aw*(1.-at))/a:W;
      coverage=a;
    } else if(uMark==19){
      // Bayer: one gapped square a cell, on or off by a 64-level 8x8 ordered threshold at two strengths, so a picture steps smoothly
      // through empty, half and full squares in the brand's tones without coarse 4x4 grid blocks.
      float th=bayer8(ivec2(cell)),g=max(1.,floor(min(uPitch.x,uPitch.y)*(1.-uDotScale)+.5));
      float lvl=tone>.5+th*.5?1.:tone>th*.5?.5:0.;
      // An empty cell keeps a small faint square, so the ground reads as a dot grid that the picture fills.
      vec2 d=floor(c-max(1.,floor(min(uPitch.x,uPitch.y)*.3))*.5);
      coverage=lvl>0.?box(p,vec2(0.),uPitch-g)*lvl:box(p,d,d+max(1.,floor(min(uPitch.x,uPitch.y)*.3)))*.35;
    } else if(uMark==20){
      // Blue noise: GPU-baked 128x128 isotropic toroidal Void-and-Cluster + radial FFT blue-noise threshold (zero 4K tiling or crosshatch).
      float th=texelFetch(uBlueNoise,ivec2(cell)&127,0).r;
      float g=uDotScale>=.98?0.:max(1.,floor(min(uPitch.x,uPitch.y)*(1.-uDotScale)+.5));
      coverage=tone>th?(g>0.?box(p,vec2(0.),uPitch-g):1.):0.;
    } else if(uMark==7){
      // Dither: a fine 64-level 8x8 Bayer screen at about five dots a cell, lit where the cell's tone passes the threshold.
      ivec2 b=ivec2(floor(frag/max(1.,floor(side/5.))));
      coverage=tone>bayer8(b)?1.:0.;
    } else if(uMark==8){
      // Hex: a flat-topped hexagon filling the cell.
      vec2 h=abs((local-c)/(uPitch*.49));
      coverage=cover(max(h.y-.866,h.x*.866+h.y*.5-.866)*side*.49)*fade;
    } else if(uMark==9){
      // LED: a round lamp with a soft halo and a specular glint, separated by an unlit matrix.
      float r=side*.39,d=length(local-c);
      coverage=max(cover(d-r),.3*exp(-pow(max(0.,d-r)/(side*.12),2.)))*fade;
      rgb=mix(rgb,vec3(1.),.35*disc(local,uPitch*vec2(.43,.4),side*.11));
    } else if(uMark==10){
      // CMYK: the cell's hue separated into offset cyan, magenta and yellow dots, each sized by its share of the tone. The
      // key screen carries the neutral share in the ink's own lightness, since a light ink on a dark page has no black.
      float top=max(rgb.r,max(rgb.g,rgb.b)),low=min(rgb.r,min(rgb.g,rgb.b));
      vec3 cmy=(top-rgb)/max(top,.001);
      float a=0.;vec3 col=vec3(1.);
      lay(col,a,vec3(top),disc(local,c,side*.48*sqrt(tone*low/max(top,.001))));
      lay(col,a,vec3(0.,1.,1.),disc(local,uPitch*vec2(.36,.36),side*.48*sqrt(tone*cmy.x)));
      lay(col,a,vec3(1.,0.,1.),disc(local,uPitch*vec2(.64,.36),side*.48*sqrt(tone*cmy.y)));
      lay(col,a,vec3(1.,1.,0.),disc(local,uPitch*vec2(.5,.66),side*.48*sqrt(tone*cmy.z)));
      rgb=col;coverage=a;
    } else if(uMark==11||uMark==16){
      // Stipple and pointillism: four jittered marks a cell, their size following the tone.
      coverage=0.;vec3 col=rgb;
      for(int m=0;m<4;m++){
        vec2 o=vec2(float(m%2),float(m/2));
        float j=hash(cell*2.+o+SEED),jy=hash(cell+o*11.+SEED+1.);
        vec2 at=((o+.5)/2.+(vec2(j,jy)-.5)*ROUGH*.28)*uPitch;
        float r=min(min(min(at.x,uPitch.x-at.x),min(at.y,uPitch.y-at.y)),side*min(.245,.21*sqrt(tone)*(1.-ROUGH*j*.35)));
        float k=uMark==11?disc(local,at,r):ellipse(local,at,vec2(r,r*.64),j*3.14159);
        if(uMark==16&&k>coverage)col=uSourceColor>.5?clamp(rgb+(j-.5)*ROUGH*.25*vec3(1.,-.4,-1.),0.,1.):rgb*(1.+(j-.5)*ROUGH*.5);
        coverage=max(coverage,k);
      }
      rgb=col;
    } else if(uMark==12||uMark==13){
      // Engraving and crosshatch: parallel cuts whose weight follows the tone; crossings join only in the darker tones.
      float cv=tone*(1.-ROUGH*grain*.3),px=uPitch.y,P=uLine.x,W=uLine.y*.72*P;
      coverage=cuts(w,DIR,P,min(.94*P,W*cv),px);
      if(uMark==13){
        coverage=max(coverage,cuts(w,vec2(-DIR.y,DIR.x),P,min(.94*P,W*max(0.,cv*1.5-.3)),px)*step(.2,cv));
        coverage=max(coverage,cuts(w,normalize(DIR+vec2(-DIR.y,DIR.x)),P,min(.94*P,W*max(0.,cv*2.-1.2)),px)*step(.6,cv));
      }
      // Sparkle: now and then a lit cell catches a small bright square, picked afresh a few times a second.
      if(uLine.z>0.&&tone>.2&&hash(cell*1.7+uInlay.z*.53)<uLine.z){float sq=max(1.,floor(side*.3+.5));vec2 lo=floor(c-sq*.5);float k=box(p,lo,lo+sq);coverage=max(coverage,k);rgb=mix(rgb,vec3(1.),k*.6);}
    } else if(uMark==14){
      // Woodblock: broad carved bands in five stepped weights, their edges wavering along the grain.
      float cv=ceil(tone*(1.-ROUGH*grain*.3)*5.)/5.,width=min(.94,.72*cv);
      float proj=dot(vec2(-DIR.y,DIR.x),w),line=floor(proj+.5),along=dot(DIR,w);
      float cut=sin(along*5.3+line*1.9+SEED)*.5+sin(along*13.1+line)*.25;
      coverage=cover((abs(proj-line)-width*.5*(1.+ROUGH*cut*.5))*uPitch.y);
    } else if(uMark==15){
      // Risograph: two offset screens, the main ink and the coral second ink, misregistered along the screen angle.
      float split=uSourceColor>.5?clamp(.5+(rgb.r-rgb.b)*.5,0.,1.):.5,r=side*min(.48,.44*sqrt(tone));
      float a=0.;vec3 col=rgb;
      lay(col,a,rgb,disc(local,c,r*sqrt(.35+(1.-split)*.65)));
      lay(col,a,SECOND,disc(local,c+DIR*.2*.38*side,r*sqrt(.3+split*.7)*(1.-ROUGH*hash(cell+SEED+13.)*.3)));
      rgb=col;coverage=a;
    } else coverage=0.;
  }
  if(uSurface>0)return vec4(rgb,coverage);
  return vec4(rgb*coverage+under.rgb*(1.-coverage),coverage+under.a*(1.-coverage));
}
void main(){
  vec2 frag=vec2(gl_FragCoord.x,uResolution.y-gl_FragCoord.y);
  if(uPost2.y>0.){
    // Curvature: the picture bows outward as on a tube, normalised so its corners stay near the frame; outside it is empty.
    vec2 q=frag/uResolution-.5;
    float k=uPost2.y*.5;
    q=q*(1.+k*dot(q,q)*vec2(1.,1.))/(1.+k*.5);
    frag=(q+.5)*uResolution;
    if(frag.x<0.||frag.y<0.||frag.x>=uResolution.x||frag.y>=uResolution.y){outColor=vec4(0.);return;}
  }
  // Glitch: a few bands of rows slip sideways, new ones a few times a second, each with its colour split apart.
  float slip=0.;
  if(uPost3.y>0.){
    float band=floor(frag.y/(uPitch.y*1.5)),step=floor(uPost2.z*6.);
    if(hash(vec2(band,step))>1.-uPost3.y*.3)slip=(hash(vec2(band,step+3.))-.5)*uResolution.x*.1*uPost3.y;
    frag.x=clamp(frag.x+slip,0.,uResolution.x-1.);
  }
  vec4 c=(uSurface<=2||uSurface>=7)?drawAt(frag):vec4(0.);
  /*__SURFACE_BODY__*/
  if(slip!=0.){
    vec2 o=vec2(max(2.,abs(slip)*.15),0.);
    vec4 r=drawAt(clamp(frag+o,vec2(0.),uResolution-1.)),b=drawAt(clamp(frag-o,vec2(0.),uResolution-1.));
    c=vec4(r.r,c.g,b.b,max(c.a,max(r.a,b.a)));
  }
  if(uPost2.x>0.){
    // Chromatic split: red and blue drawn a little apart, more toward the edges.
    vec2 q=frag/uResolution-.5,d=q*dot(q,q)*uPost2.x*uResolution.y*.08+normalize(q+1e-5)*uPost2.x*1.5;
    vec4 r=drawAt(clamp(frag+d,vec2(0.),uResolution-1.)),b=drawAt(clamp(frag-d,vec2(0.),uResolution-1.));
    c=vec4(r.r,c.g,b.b,max(c.a,max(r.a,b.a)));
  }
  if(uPost.x>0.){
    // Bloom: the cells' light, blurred through its mip chain at two radii, laid over in screen-like fashion.
    vec2 uv=frag/uPitch/vec2(textureSize(uGlow,0));
    float l=log2(max(uPost.y,.5));
    vec3 g=textureLod(uGlow,uv,l).rgb*.55+textureLod(uGlow,uv,l+1.5).rgb*.45;
    vec3 add=g*uPost.x;
    c.rgb=c.rgb+add*(1.-c.rgb*.5);
    c.a=max(c.a,min(1.,max(add.r,max(add.g,add.b))));
  }
  if(uPost.z>0.){
    // Scanlines: two thin dark bands a text row, as on a tube.
    float s=.5-.5*cos(frag.y*6.2831853*uPost2.w/uPitch.y);
    c.rgb*=1.-uPost.z*.45*s;
  }
  if(uPost.w>0.){
    // Film grain, new each frame, in the drawn light only so a transparent ground stays clear.
    float n=hash(floor(frag)+fract(uPost2.z*7.13)*vec2(91.7,37.3))-.5;
    c.rgb=clamp(c.rgb+n*uPost.w*.22*c.a,0.,1.);
  }
  if(uPost3.w>0.&&c.a>0.){
    // Tint, on the colour before its alpha: 'color' keeps each character's lightness and takes the tint's hue.
    vec3 rgb=c.rgb/c.a,t=uTint.rgb,m;
    float lum=dot(rgb,vec3(.299,.587,.114));
    if(uTint.w<.5)m=clamp(t+(lum-dot(t,vec3(.299,.587,.114))),0.,1.);
    else if(uTint.w<1.5)m=rgb*t;
    else if(uTint.w<2.5)m=1.-(1.-rgb)*(1.-t);
    else m=mix(2.*rgb*t,1.-2.*(1.-rgb)*(1.-t),step(.5,rgb));
    c.rgb=mix(rgb,m,uPost3.w)*c.a;
  }
  if(uPost3.z>0.){
    // Film dust: sparse specks and short hairs of the ink, drifting to new places twice a second.
    vec2 g=floor(frag/max(2.,uPitch.y*.2));float tt=floor(uPost2.z*2.);
    float speck=step(1.-uPost3.z*.004,hash(g+tt*vec2(17.,29.)));
    vec2 h=floor(frag/vec2(max(2.,uPitch.y*.15),uPitch.y*3.));
    float hair=step(1.-uPost3.z*.0015,hash(h+tt*vec2(5.,11.)+3.))*step(abs(fract(frag.x/max(2.,uPitch.y*.15))-.5),.18);
    float k=max(speck,hair)*.7;
    c=vec4(c.rgb+uFade.rgb*k*(1.-c.a),c.a+k*(1.-c.a));
  }
  if(uPost3.x>0.){
    // Vignette: the drawn layer fades toward the edges, so it works over a light page and a dark one alike.
    vec2 q=frag/uResolution-.5;
    c*=1.-uPost3.x*smoothstep(.18,.72,length(q*vec2(uResolution.x/uResolution.y,1.)*.75));
  }
  outColor=c;
}`;
/**
 * True Retina per-pixel surface evaluator spliced ONLY when uSurface > 0 (ascii | hybrid | grain | gradient | bayer | halftone):
 * - All 17 analytic GPU scenes evaluate continuous GLSL math directly at native Retina pixels (ZERO texture upscaling or pixelation).
 * - Stateful simulations (Shockwave, Estuary, Capillary, Fluid) sample uSurfSource via 4-tap C2 cubic B-spline interpolation.
 * - Quiet regions rest cleanly on deep calibrated darkroom ground (uRamp[0]) with 24fps monochrome silver-halide grain.
 */
const FIELD_SURFACE_DECLS = `
uniform sampler2D uSurfSource;
uniform vec4 uSurfSourceMap;
uniform int uSurfScene;
uniform float uSurfScale;
uniform vec4 uSurfClear, uSurfClearInfo;
uniform vec4 uSurfPulse[4];
float sNoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float sFbm(vec2 p){float v=0.,a=.5;mat2 rot=mat2(.8,.6,-.6,.8);for(int i=0;i<5;i++){v+=a*sNoise(p);p=rot*p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
// Exact 4-tap hardware-bilinear cubic B-spline filter (C2 smooth, strictly non-negative weights -> zero ringing or stair-stepping).
vec4 sampleSurfCubic(sampler2D tex,vec2 uv){
  vec2 sz=vec2(textureSize(tex,0));
  vec2 p=uv*sz-.5,f=fract(p),i=p-f,f2=f*f,f3=f2*f;
  vec2 w0=(1./6.)*(-f3+3.*f2-3.*f+1.);
  vec2 w1=(1./6.)*(3.*f3-6.*f2+4.);
  vec2 w2=(1./6.)*(-3.*f3+3.*f2+3.*f+1.);
  vec2 w3=(1./6.)*f3;
  vec2 s0=w0+w1,s1=w2+w3;
  vec2 t0=clamp((i-.5+w1/s0)/sz,vec2(.5)/sz,vec2(1.)-.5/sz);
  vec2 t1=clamp((i+1.5+w3/s1)/sz,vec2(.5)/sz,vec2(1.)-.5/sz);
  return (textureLod(tex,vec2(t0.x,t0.y),0.)*s0.x+textureLod(tex,vec2(t1.x,t0.y),0.)*s1.x)*s0.y
       +(textureLod(tex,vec2(t0.x,t1.y),0.)*s0.x+textureLod(tex,vec2(t1.x,t1.y),0.)*s1.x)*s1.y;
}
// Smooth 3x3 B-spline hover wake read from uUnder.b (captures Lantern, Fluid, Trail, and custom hover effects cleanly).
float sampleSurfWake(vec2 frag){
  ivec2 sz=textureSize(uUnder,0);
  vec2 p=frag/uPitch-.5,i=floor(p),f=fract(p);
  vec2 w0=(1.-f)*(1.-f)*.5,w1=.5+f-f*f,w2=f*f*.5;
  float sum=0.;
  for(int dy=-1;dy<=1;dy++){
    float wy=dy==-1?w0.y:dy==0?w1.y:w2.y;
    for(int dx=-1;dx<=1;dx++){
      float wx=dx==-1?w0.x:dx==0?w1.x:w2.x;
      ivec2 cc=clamp(ivec2(i)+ivec2(dx,dy),ivec2(0),sz-1);
      sum+=texelFetch(uUnder,cc,0).b*(wx*wy);
    }
  }
  return clamp(sum,0.,1.);
}
float generatedSurf(vec2 uv,float aspect){
  vec2 p=(uv-.5)*vec2(aspect,1.)*uSurfScale;
  float uTime=uSurfaceInfo.x;
  float t=uTime+40.,px=uPitch.y/max(1.,uResolution.y)*uSurfScale;
  float fwScale=max(1.,uPitch.y*.32);
  if(uSurfScene==1){
    float tt=uTime*.08;
    vec2 q=vec2(sFbm(p*1.6+tt),sFbm(p*1.6-tt+3.1));
    return smoothstep(.24,.84,sFbm(p*1.8+q*1.6+vec2(tt*.6,-tt*.4)));
  }
  if(uSurfScene==2){
    float r=.36,d=length(p),a=uTime*.25;
    vec3 l=normalize(vec3(cos(a)*.8,.55,sin(a)*.6+.6));
    if(d<r){
      vec3 n=normalize(vec3(p.x,-p.y,sqrt(r*r-d*d)));
      float diffuse=max(dot(n,l),0.),rim=pow(1.-n.z,2.5);
      float lon=atan(n.x,n.z)+uTime*.35,lat=asin(clamp(n.y,-1.,1.));
      float bands=.5+.25*sin(lat*14.)+.25*sin(lon*6.);
      return clamp(diffuse*.85+rim*.5+bands*.12,0.,1.);
    }
    return exp(-pow((d-r)*9.,2.))*.42;
  }
  if(uSurfScene==4){
    float tt=uTime*.045;
    vec2 q=p*1.15;
    vec2 w=vec2(sFbm(q*.7+vec2(tt,-tt*.7)),sFbm(q*.7+vec2(4.3-tt*.8,tt+1.7)));
    float n=sFbm(q+w*1.3+vec2(tt*.4,tt*.25));
    return smoothstep(.34,.74,n);
  }
  if(uSurfScene==5){
    float s=sin((dot(p,vec2(.94,.33))/.95-uTime/9.)*6.2831853);
    float c=sin((dot(p,vec2(.6,-.8))/.58-uTime/13.)*6.2831853+s*.9);
    float k=sin((dot(p,vec2(-.29,.96))/.36+uTime/17.)*6.2831853);
    return smoothstep(.26,.90,.5+.5*(s*.5+c*.35+k*.15));
  }
  if(uSurfScene==6){
    float tt=t*.12,a=0.,b=0.;
    for(int l=0;l<2;l++){
      float f=float(l),sc=5.4+f*2.4;
      vec2 q=(l==0?p:mat2(.8,-.6,.6,.8)*p)*sc;
      q+=vec2(sin(q.y*.45+tt*(1.+f*.3)),cos(q.x*.4-tt*(.8+f*.4)))*1.3;
      float v=sin(q.x+1.4*sin(q.y*.7+tt))+sin(q.y*1.1+1.2*sin(q.x*.8-tt*1.3))*.9;
      float wv=max(fwidth(v),1e-4)*fwScale;
      float line=(1.-smoothstep(.25,1.6,abs(v)/wv))*(l==0?.84:.68)+exp(-abs(v)/(wv*3.8))*.34;
      if(l==0)a=line;else b=line;
    }
    float pulse=.88+.12*sin(tt*3.+p.x*1.7-p.y*1.1);
    float light=max(a,b)+.34*min(a,b);
    return clamp(pow(max(0.,light),1.25)*pulse*.94,0.,1.);
  }
  if(uSurfScene==7){
    float tt=t*.02;
    vec2 q=p*1.15+vec2(tt,-tt*.6);
    float h=sNoise(q)*.62+sNoise(q*2.07+3.1)*.27+sNoise(q*4.3-tt+7.)*.11;
    h+=.08*sin(tt*2.+p.x*.8);
    float k=h*13.,w=max(fwidth(k),1e-4)*fwScale,d=abs(fract(k+.5)-.5)/w;
    float major=mod(floor(k+.5),5.)<.5?1.:0.;
    float line=(1.-smoothstep(.35,1.45-major*.2,d))*mix(.60,1.,major);
    float glow=exp(-d*.52)*mix(.18,.36,major);
    float relief=smoothstep(.28,.88,h)*.18;
    return clamp(relief+line*.78+glow,0.,1.);
  }
  if(uSurfScene==8){
    float tt=t*.05,a=0.;
    for(int n=0;n<3;n++){
      float f=float(n),near=f/2.;
      float x=p.x*(1.3-near*.4)+f*3.7;
      float hem=-.28+near*.3+.16*sin(x*1.3+tt*(.9+f*.25)+f*2.)+.045*sin(x*3.4-tt*1.5+f);
      float d=hem-p.y;
      float body=d>0.?exp(-d/(.14+near*.26))*(.45+.55*exp(-d/.03)):exp(-d*d/.0004);
      float fold=.5+.5*sin(x*2.1+tt*.9+f*1.7+.7*sin(x*.8-tt*.6));
      float ray=.35+.65*sNoise(vec2(p.x*22.+f*9.,tt*.7+f))*(.65+.35*sNoise(vec2(p.x*64.-f*4.,tt*1.1)));
      float layer=clamp(body*(.12+.88*fold*fold)*(.25+.75*ray)*(.4+near*.6)*4.0,0.,1.);
      a=1.-(1.-a)*(1.-layer);
    }
    return smoothstep(.10,.90,a);
  }
  if(uSurfScene==9){
    float tone=0.,g=.72;
    vec2 q=p/g,id=floor(q);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j),h=vec2(hash(c),hash(c+7.3));
      float period=5.+h.x*5.,age=fract(t*.3/period*4.+h.y);
      vec2 at=(c+.2+.6*h)*g;
      float d=length(p-at),r=age*.62;
      float rings=max(0.,cos((d-r)*34.))*exp(-pow((d-r)/.11,2.));
      tone+=rings*pow(1.-age,1.8)*smoothstep(0.,.06,age)*(.7+.3*h.x);
    }
    return clamp(tone*1.32,0.,1.);
  }
  if(uSurfScene==10){
    vec2 r=vec2(min(.46,aspect*.4),min(.34,.36/max(aspect,.01)*.5+.2));
    vec2 e=p/r;
    float d=length(e),tt=t*.07,k=min(r.x,r.y);
    float breathe=1.+.04*sin(tt*3.1);
    vec2 dir=normalize(e+vec2(1e-5,0.));
    float c1=cos(tt),s1=sin(tt),c2=cos(-tt*1.35),s2=sin(-tt*1.35);
    vec2 d1=mat2(c1,-s1,s1,c1)*dir,d2=mat2(c2,-s2,s2,c2)*dir;
    float rays=.5+.5*sNoise(d1*2.4+vec2(3.1,1.7))*(.6+.4*sNoise(d2*5.2+vec2(7.3,4.9)));
    float s=(d-breathe)*k;
    float rim=exp(-pow(s/.024,2.));
    float corona=exp(-max(0.,s)/(.11+.08*rays))*smoothstep(-.045,.015,s)*rays*smoothstep(.38,.12,s);
    return clamp(rim*(.52+.40*rays)+corona*.74,0.,1.);
  }
  if(uSurfScene==11){
    float tt=t*.05;
    vec2 a=vec2(-.3+.12*sin(tt),.07*cos(tt*1.3)),b=vec2(.3+.1*cos(tt*.8),-.06*sin(tt*1.1));
    float f=6.2831853/max(px*4.6,.004);
    float m=cos(length(p-a)*f)+cos(length(p-b)*f);
    return smoothstep(.55,1.98,m);
  }
  if(uSurfScene==12){
    float tt=t*.07,m=0.;
    for(int n=0;n<4;n++){
      float f=float(n)*1.7;
      vec2 c=vec2(.66*sin(tt*(.7+f*.13)+f),.34*cos(tt*(.9-f*.07)+f*1.3));
      float s=.3+.07*sin(tt+f);
      m+=exp(-dot(p-c,p-c)/(s*s))*(.8-float(n)*.1);
    }
    return smoothstep(.05,1.08,m);
  }
  if(uSurfScene==13){
    float tone=0.,cw=uPitch.x/max(1.,uResolution.x),ch=uPitch.y/max(1.,uResolution.y);
    float col=floor(uv.x/cw);
    float xProf=exp(-pow((fract(uv.x/cw)-.5)*2.9,2.));
    for(int n=0;n<3;n++){
      float f=float(n);
      for(int k=0;k<2;k++){
        float seed=f*13.1+float(k)*41.7,h=hash(vec2(col,seed));
        if(h<1.-(.5-f*.15))continue;
        float speed=(.045+f*.07)*(.75+.5*hash(vec2(col,seed+2.)));
        float tail=.12+f*.16,y=fract(t*speed+hash(vec2(col,seed+5.)))*(1.+tail*2.)-tail;
        float d=y-uv.y;
        if(d<0.||d>tail)continue;
        float head=exp(-pow(d/(ch*1.1),2.));
        tone=max(tone,max(head*(.65+f*.18),pow(1.-d/tail,1.6)*(.32+f*.32))*xProf);
      }
    }
    return clamp(tone,0.,1.);
  }
  if(uSurfScene==14){
    float g=.23,tt=t*.18;
    vec2 q=p/g,id=floor(q);
    vec2 pts[9];
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j);
      float h=hash(c),k=hash(c+3.7);
      pts[(j+1)*3+i+1]=c+.5+.36*vec2(sin(tt*(.6+h)+h*6.28),cos(tt*(.5+k)+k*6.28));
    }
    float line=0.,star=0.,lw=max(px/g*.65,.016);
    for(int n=0;n<9;n++){
      vec2 e=q-pts[n];
      float d2=dot(e,e),tw=.82+.18*sin(tt*3.+float(n)*1.7);
      star=max(star,max(exp(-d2/(lw*lw*2.0)),.44*exp(-d2/(lw*lw*11.)))*tw);
      for(int m=n+1;m<9;m++){
        vec2 a=pts[n],ba=pts[m]-a;
        float len=length(ba);
        if(len>1.35)continue;
        float hh=clamp(dot(q-a,ba)/dot(ba,ba),0.,1.);
        float d=length(q-a-ba*hh);
        float seg=(1.-smoothstep(lw*.22,lw*.82,d))*.78+exp(-d/(lw*2.2))*.30;
        line=max(line,seg*smoothstep(1.35,.55,len));
      }
    }
    return clamp(max(line,star),0.,1.);
  }
  if(uSurfScene==15){
    float tt=t*.16;
    vec2 q=p*1.22;
    vec2 w=vec2(sNoise(q*.78+vec2(tt*.45,-tt*.32)+11.7),sNoise(q*.78+vec2(-tt*.35+7.1,tt*.42+11.7)))*.88;
    float elev=clamp(sFbm(q+w)*1.24-.08,0.,1.);
    float band=elev*8.5,wb=max(fwidth(band),.0028*uSurfScale)*fwScale,dLine=abs(fract(band+.5)-.5)/wb;
    float contour=1.-smoothstep(.32,1.4,dLine);
    float idxBand=elev*2.125,wi=max(fwidth(idxBand),.0008*uSurfScale)*fwScale,dIdx=abs(fract(idxBand+.5)-.5)/wi;
    float indexLine=1.-smoothstep(.36,1.5,dIdx);
    float terrace=smoothstep(.25,.92,elev)*.26;
    float halo=exp(-dLine*.55)*.18+exp(-dIdx*.48)*.26;
    return clamp(terrace+contour*.54+indexLine*.42+halo,0.,1.);
  }
  if(uSurfScene==16){
    float tt=t*.22;
    vec2 q=p*1.12;
    vec2 w=vec2(sFbm(q*.92+vec2(tt*.35,-tt*.22)+17.3),sFbm(q*.92+vec2(-tt*.25+4.8,tt*.31+17.3)));
    float flow=q.x*1.48+q.y*.86+w.x*2.35+w.y*1.65-tt*.62;
    float fold=sin(flow*2.6)*.65+cos((q.x*.92-q.y*1.28+w.y*2.25)*2.2+tt*.48)*.35;
    float body=smoothstep(-.22,.76,fold)*.58;
    float crest=exp(-pow((fold-.62)/.18,2.))*.58;
    return clamp(body+crest,0.,1.);
  }
  if(uSurfScene==17){
    float tt=t*.30;
    vec2 ca=vec2(-.24+.16*cos(tt*.42+1.9),-.06+.16*sin(tt*.34+1.9));
    vec2 cb=vec2(.24+.18*sin(tt*.31+3.2),.06+.16*cos(tt*.39+2.5));
    float dA=length(p-ca),dB=length(p-cb);
    float rA=.5+.5*cos(dA*19.-tt*1.5),rB=.5+.5*cos(dB*16.+tt*1.2);
    float moire=abs(rA-rB);
    float carrier=(rA*.55+rB*.45)*.45+moire*.64;
    float c45=.70710678;
    vec2 rp=mat2(c45,-c45,c45,c45)*p;
    float screen=.92+.08*cos(rp.x*42.)*cos(rp.y*42.);
    float env=smoothstep(1.35,.22,min(dA,dB));
    return clamp(smoothstep(.16,.92,carrier*screen)*(.38+.62*env),0.,1.);
  }
  return 0.;
}`;

const FIELD_SURFACE_BODY = `
  {
    vec2 uv=frag/max(vec2(1.),uResolution);
    float aspect=uResolution.x/max(1.,uResolution.y);
    float rawVal=0.;
    if(uSurfScene==0){
      vec2 s=uv*uSurfSourceMap.xy+uSurfSourceMap.zw;
      bool inside=!(s.x<0.||s.y<0.||s.x>1.||s.y>1.);
      rawVal=inside?dot(sampleSurfCubic(uSurfSource,s).rgb,vec3(.2126,.7152,.0722)):0.;
    } else if(uSurfScene!=3){
      rawVal=generatedSurf(uv,aspect);
    }
    float wake=sampleSurfWake(frag);
    float pulseAdd=0.;
    for(int i=0;i<4;i++){
      if(uSurfPulse[i].w<=0.)continue;
      float dist=length((uv-uSurfPulse[i].xy)*vec2(aspect,1.)),front=uSurfPulse[i].z*.95;
      float ring=exp(-pow((dist-front)/.085,2.))*uSurfPulse[i].w*exp(-uSurfPulse[i].z*.9);
      pulseAdd+=ring*.82;
    }
    float calm=1.;
    if(uSurfClear.z>0.){
      vec2 half_=uSurfClear.zw*.5*vec2(aspect,1.),q=(uv-uSurfClear.xy-uSurfClear.zw*.5)*vec2(aspect,1.);
      float dz;
      if(uSurfClearInfo.y>.5){vec2 e=abs(q)-half_;dz=length(max(e,0.))+min(max(e.x,e.y),0.);}
      else dz=(length(q/max(half_,vec2(1e-4)))-1.)*min(half_.x,half_.y);
      calm=mix(.12,1.,smoothstep(-.04,max(.06,uSurfClearInfo.x),dz));
    }
    float val=clamp(rawVal*calm+(wake*.60+pulseAdd)*mix(calm,1.,uSurfClearInfo.z),0.,1.);
    float ridge=clamp(length(vec2(dFdx(val),dFdy(val)))*max(2.5,uPitch.y*.48),0.,1.);
    vec3 ground=uRampCount>1.5?uRamp[0]:vec3(.102,.102,.110);
    vec3 peak=uRampCount>1.5?rampAt(1.):vec3(.96);
    float tCol=clamp(val,0.,1.);
    vec3 palCol=uRampCount>1.5?rampAt(tCol):mix(ground,peak,tCol);
    if(uSurface==1){
      vec3 bg=surfThermalGrain(ground,gl_FragCoord.xy,uSurfaceInfo.y,uSurfaceInfo.x,.042);
      vec3 gCol=uRampCount>1.5?mix(rampAt(clamp(tCol*1.06+.10,.14,1.)),peak,clamp(ridge*.24+wake*.35,0.,.55)):mix(c.rgb,peak,clamp(wake*.35,0.,.55));
      float vis=smoothstep(.02,.12,val+wake*.45+c.a*.25);
      c=vec4(mix(bg,gCol,clamp(c.a*1.15,0.,1.)*vis),1.);
    } else if(uSurface==2){
      vec3 base=mix(palCol,peak,clamp(ridge*.20+wake*.26,0.,.45)*smoothstep(.08,.55,val));
      base=surfThermalGrain(base,gl_FragCoord.xy,uSurfaceInfo.y,uSurfaceInfo.x,.045);
      vec3 rInk=uRampCount>1.5?mix(rampAt(clamp(tCol+.22,.25,1.)),peak,smoothstep(.42,.92,tCol)*.62):peak;
      float mask=clamp(c.a*smoothstep(.09,.44,val+ridge*.28+wake*.42),0.,1.);
      c=vec4(mix(base,rInk,mask*.88),1.);
    } else if(uSurface==3){
      vec3 base=mix(palCol,peak,clamp(ridge*.18+wake*.24,0.,.42)*smoothstep(.10,.60,val));
      c=vec4(surfThermalGrain(base,gl_FragCoord.xy,uSurfaceInfo.y,uSurfaceInfo.x,.082),1.);
    } else if(uSurface==4){
      vec3 base=mix(palCol,peak,clamp(ridge*.24+wake*.28,0.,.50)*smoothstep(.10,.62,val));
      c=vec4(surfThermalGrain(base,gl_FragCoord.xy,uSurfaceInfo.y,uSurfaceInfo.x,.012),1.);
    } else if(uSurface==5){
      float pitch=max(1.5,uPitch.y/max(1.,uSurfaceInfo.y)*.22);
      vec2 px=gl_FragCoord.xy/max(1.,uSurfaceInfo.y);
      float b=bayer8(ivec2(floor(px/pitch)));
      vec3 col=uRampCount>1.5?rampQuant(tCol,b):mix(ground,peak,step(b,tCol));
      c=vec4(col,1.);
    } else if(uSurface==6){
      float pitch=max(4.,uPitch.y/max(1.,uSurfaceInfo.y)*.62);
      vec2 px=gl_FragCoord.xy/max(1.,uSurfaceInfo.y);
      float c45=.70710678;
      vec2 rot=mat2(c45,-c45,c45,c45)*px;
      float r=length(fract(rot/pitch)-.5);
      float rad=sqrt(clamp(tCol,0.,.96))*.50;
      float dotMask=smoothstep(rad+.06,rad-.06,r)*smoothstep(.03,.12,tCol);
      vec3 inkCol=uRampCount>1.5?rampAt(clamp(tCol*.92+.16,.18,1.)):peak;
      c=vec4(mix(ground,inkCol,dotMask),1.);
    } else if(uSurface>=7){
      // Unified Physically-Based Luxury Optical Materials across ALL 25 Backgrounds, GlyphFields & 3D Globes!
      // uSurface: 7=Liquid Mercury, 8=Prismatic Glass, 9=24K Gold Foil, 10=Kinetic Silk
      vec2 cellUv=fract(frag/max(vec2(1.),uPitch));
      vec2 pCell=cellUv*2.-1.;
      vec2 gVal=vec2(dFdx(val),dFdy(val))*max(4.5,uPitch.y*1.25);
      vec3 Nmacro=normalize(vec3(-gVal.x,-gVal.y,1.));
      vec2 capBox=abs(pCell)-vec2(.76,.80);
      float capSdf=length(max(capBox,0.))+min(max(capBox.x,capBox.y),0.)-.14;
      float pillMask=1.-smoothstep(-.08,.06,capSdf);
      float domeZ=sqrt(max(.08,1.-dot(pCell*.72,pCell*.72)));
      vec3 Ndome=normalize(vec3(pCell.x*.85,pCell.y*.85,domeZ));
      float lTime=uSurfaceInfo.x*.55;
      vec2 lightPos=vec2(.5+cos(lTime)*.28,.36+sin(lTime*.72)*.18);
      vec3 V=normalize(vec3((.5-uv.x)*.35,(.5-uv.y)*.35,1.));
      vec3 L1=normalize(vec3((lightPos.x-uv.x)*2.2,(lightPos.y-uv.y)*2.2,.68));
      vec3 L2=normalize(vec3(-.72,-.48,.50));
      float shaped=pow(clamp(val,0.,1.),.85);
      float gMask=clamp(c.a*1.15,0.,1.);
      vec3 basePal=uRampCount>1.5?palCol:mix(vec3(.22,.24,.28),vec3(.96,.97,1.),shaped);
      if(uSurface==7){
        // 7: Liquid Mercury Chrome — molten sculpted silver capsules + studio softbox reflections + laser-etched glyphs
        float beadRad=mix(.36,.96,smoothstep(.04,.56,shaped));
        vec2 bp=pCell/max(.25,beadRad);
        float beadM=1.-smoothstep(.86,1.02,length(bp*vec2(1.,.88)));
        float molten=clamp(max(beadM,smoothstep(.20,.62,shaped)*.98),0.,1.);
        vec3 N=normalize(Nmacro*.85+normalize(vec3(bp*.78*beadM,1.))*mix(.65,.26,smoothstep(.35,.85,shaped)));
        vec3 R=reflect(-V,N);
        float fres=pow(1.-max(.02,dot(N,V)),3.4);
        float strip1=smoothstep(.58,.94,R.y)*smoothstep(.58,.08,abs(R.x-.16));
        float strip2=smoothstep(.50,.92,dot(normalize(R),normalize(vec3(-.68,.44,.58))));
        float horz=exp(-abs(R.y+.06)*12.)*(.45+.55*abs(R.x));
        vec3 chromeTint=mix(vec3(.90,.93,.99),basePal,.22);
        vec3 env=(mix(vec3(.04,.045,.058),vec3(.20,.22,.26),clamp(R.y*.5+.5,0.,1.))+vec3(1.25)*strip1*.95+vec3(1.08,1.05,1.)*strip2*.85+vec3(.94,.97,1.)*horz*.42)*chromeTint;
        float spec1=pow(max(0.,dot(N,normalize(V+L1))),42.)*1.55;
        float spec2=pow(max(0.,dot(N,normalize(V+L2))),22.)*.58;
        vec3 metal=env*(.35+1.25*shaped)+vec3(1.)*spec1*(.38+.85*shaped)+vec3(.74,.86,1.)*spec2+vec3(.96,.98,1.)*fres*.62*shaped;
        vec3 etched=mix(metal*.26,vec3(1.,.99,.98)*(.75+.50*shaped),smoothstep(.52,.92,shaped));
        vec3 body=mix(metal,etched,gMask*.65)+vec3(1.)*gMask*fres*.35;
        vec3 bg=vec3(.018,.020,.026)+env*.55*gMask*smoothstep(.02,.18,shaped+ridge*.25);
        c=vec4(clamp(mix(bg,body,molten),0.,1.),1.);
      } else if(uSurface==8){
        // 8: Prismatic Crystal Glass — fluted optical crystal tiles + Cauchy spectral dispersion + frosted glyphs
        vec2 facet=sign(pCell)*smoothstep(.54,.96,abs(pCell));
        vec3 N=normalize(Nmacro*.65+vec3(facet*.92+pCell*.28,1.));
        float fres=pow(1.-max(.02,dot(N,V)),3.1);
        float bevel=smoothstep(.62,.94,max(abs(pCell.x),abs(pCell.y)));
        float phase=dot(facet,normalize(lightPos-uv+vec2(.001)))*3.14159+(uv.x-uv.y)*4.+uSurfaceInfo.x*.5;
        vec3 spectral=.5+.5*cos(phase+vec3(0.,2.094,4.188));
        vec3 core=mix(basePal,basePal*vec3(1.18,1.02,1.24),.32)*(.28+1.12*shaped);
        float dSpec=pow(max(0.,dot(N,normalize(V+L1))),58.)*1.65;
        float rSpec=pow(max(0.,dot(N,normalize(V+L2))),28.)*.65;
        vec3 frosted=mix(core*1.45+vec3(.18,.22,.28),vec3(1.,.99,1.),.35+.35*fres);
        vec3 tile=mix(core,frosted,gMask*(.45+.45*shaped))+spectral*(bevel*.45+gMask*.28)*(.28+.78*shaped)+vec3(1.)*(dSpec*(.30+.70*bevel+.45*gMask)+rSpec*.45);
        float pres=pillMask*smoothstep(.02,.20,shaped+ridge*.32+wake*.35);
        c=vec4(clamp(mix(vec3(.015,.018,.028)+core*.14,tile,pres),0.,1.),1.);
      } else if(uSurface==9){
        // 9: 24K Gold Foil — blind-embossed obsidian cotton paper + anisotropic brushed 24K gold plates & intaglio glyphs
        float gr=hash(floor(frag*.8))*.024-.012;
        vec3 paper=vec3(.052,.046,.042)+gr;
        paper*=(.78+.42*clamp(dot(Nmacro,L1)*.5+.5,0.,1.));
        float brush=(hash(vec2(floor(frag.y*.8),floor(frag.x*.16)))-.5)*.22;
        vec3 N=normalize(Nmacro*.75+Ndome*.35+vec3(brush*.3,brush,0.));
        float fres=pow(1.-max(.02,dot(N,V)),3.2);
        vec3 H=normalize(V+L1);
        float specG=pow(max(0.,dot(N,H)),36.)*1.25+pow(max(0.,dot(N,normalize(V+L2))),18.)*.45;
        vec3 gDeep=vec3(.36,.24,.08),gRich=vec3(.90,.72,.34),gHot=vec3(1.,.95,.76);
        vec3 gold=mix(gDeep,gRich,clamp(.30+shaped*.68+max(0.,dot(N,L1))*.35,0.,1.));
        gold=mix(gold,gHot,clamp(specG*.58+fres*.35,0.,1.));
        float plateCov=pillMask*smoothstep(.34,.74,shaped);
        float glyphCov=gMask*smoothstep(.04,.22,shaped+ridge*.28+wake*.30);
        vec3 plateInt=mix(gold,gold*.42+gHot*.20,gMask*.56);
        vec3 stamped=mix(paper,plateInt,plateCov*.92);
        stamped=mix(stamped,gold,glyphCov*(1.-plateCov*.65));
        c=vec4(clamp(stamped,0.,1.),1.);
      } else {
        // 10: Kinetic Silk — contour-flowing woven iridescent satin threads + engraved micro-typography
        float ang=atan(gVal.y,gVal.x)+1.5707963;
        float ca=cos(ang),sa=sin(ang);
        float wave=sin((uv.x*ca+uv.y*sa)*92.+sin((uv.x*-sa+uv.y*ca)*18.-uSurfaceInfo.x*1.2)*1.4)*.5+.5;
        float threads=pow(wave,1.55);
        vec3 tangV=normalize(vec3(ca,sa,.08));
        float tdh=dot(tangV,normalize(V+L1));
        float sinTH=sqrt(max(0.,1.-tdh*tdh));
        float sheen=pow(sinTH,14.)*1.25;
        float broad=pow(sinTH,3.2)*.55;
        vec3 pearl=.86+.14*cos(dot(Nmacro,V)*4.+ang*.7+uSurfaceInfo.x*.3+vec3(.2,1.1,2.3));
        vec3 tBase=mix(vec3(shaped),basePal,.72)*pearl;
        vec3 bed=tBase*(.22+.62*threads*(.4+.6*broad))*smoothstep(.03,.52,shaped)+pearl*sheen*threads*.42*shaped;
        vec3 glCol=tBase*(.58+.78*broad+.42*max(0.,dot(Nmacro,L1)))+mix(vec3(1.,.98,.95),pearl,.4)*sheen*(.42+.62*shaped);
        c=vec4(clamp(mix(vec3(.018,.020,.028)+bed,glCol,gMask*smoothstep(.02,.14,shaped+ridge*.25)),0.,1.),1.);
      }
    }
  }`;

const composites = new Map<string, string>();
/**
 * The pixel pass for one mark, with or without the finishing passes: `uMark` a constant, and the post settings zero constants
 * when none is on, so the compiler drops every other mark's code and the unused passes from the per-pixel work (on a software
 * GPU, all marks in took the frame 2.5 times as long, and the unused passes another 15 %). A field changing its mark, or
 * turning its post passes on or off, builds that pass.
 */
export function fieldCompositeShader(mark: number, post = false, surface = 0): string {
  const key = `${mark}${post ? 'p' : ''}s${surface}`;
  let source = composites.get(key);
  if (!source) {
    source = FIELD_COMPOSITE
      .replace('uniform int uMark;', `const int uMark=${mark};`)
      .replace('uniform int uSurface;', `const int uSurface=${surface};`)
      .replace('/*__SURFACE_DECLS__*/', surface > 0 ? FIELD_SURFACE_DECLS : '')
      .replace('/*__SURFACE_BODY__*/', surface > 0 ? FIELD_SURFACE_BODY : '');
    if (!post) source = source.replace('uniform vec4 uPost, uPost2;', 'const vec4 uPost=vec4(0.), uPost2=vec4(0.,0.,0.,2.);').replace('uniform vec4 uPost3, uTint;', 'const vec4 uPost3=vec4(0.), uTint=vec4(0.);');
    composites.set(key, source);
  }
  return source;
}
