/** On-demand Retina surface & luxury material GLSL chunk (loaded only when surface !== "plain"). */
export const FIELD_SURFACE_DECLS = `
uniform sampler2D uSurfSource;
uniform vec4 uSurfSourceMap;
uniform int uSurfScene;
uniform float uSurfScale;
uniform vec4 uSurfClear, uSurfClearInfo;
uniform vec4 uSurfPulse[4];
uniform sampler2D uSurfClearMap;
uniform float uSurfClearMapOn;
uniform vec4 uSurfTone;
uniform vec3 uSurfPointer;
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
// Smooth 3x3 B-spline read of cell-pass surface channels:
// r = final post-effect cell tone, g = uClearMap * uVignette mask, b = signed hover/tap/fx delta (0.5 = 0), a = fxInk amount.
vec4 sampleSurfUnder(vec2 frag){
  ivec2 sz=textureSize(uUnder,0);
  vec2 p=frag/uPitch-.5,i=floor(p),f=fract(p);
  vec2 w0=(1.-f)*(1.-f)*.5,w1=.5+f-f*f,w2=f*f*.5;
  vec4 sum=vec4(0.);
  for(int dy=-1;dy<=1;dy++){
    float wy=dy==-1?w0.y:dy==0?w1.y:w2.y;
    for(int dx=-1;dx<=1;dx++){
      float wx=dx==-1?w0.x:dx==0?w1.x:w2.x;
      ivec2 cc=clamp(ivec2(i)+ivec2(dx,dy),ivec2(0),sz-1);
      sum+=texelFetch(uUnder,cc,0)*(wx*wy);
    }
  }
  return clamp(sum,0.,1.);
}
vec3 sampleSurfInk(vec2 frag){
  ivec2 sz=textureSize(uCells,0);
  vec2 p=frag/uPitch-.5,i=floor(p),f=fract(p);
  vec2 w0=(1.-f)*(1.-f)*.5,w1=.5+f-f*f,w2=f*f*.5;
  vec3 sum=vec3(0.);
  for(int dy=-1;dy<=1;dy++){
    float wy=dy==-1?w0.y:dy==0?w1.y:w2.y;
    for(int dx=-1;dx<=1;dx++){
      float wx=dx==-1?w0.x:dx==0?w1.x:w2.x;
      ivec2 cc=clamp(ivec2(i)+ivec2(dx,dy),ivec2(0),sz-1);
      sum+=texelFetch(uCells,cc,0).rgb*(wx*wy);
    }
  }
  return clamp(sum,0.,1.);
}
float sampleSurfWake(vec2 frag){
  vec4 su=sampleSurfUnder(frag);
  return clamp(max(abs((su.b-.5)*2.),su.a),0.,1.);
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
  if(uSurfScene==18){
    float sy=abs(p.y),de=max(0.,.5-sy);
    float sway=(sNoise(vec2(p.x*3.4,sy*3.8-uTime*.36))-.5)*.028;
    float r=length(vec2(p.x*.72,sy+.06)),halfW=.085+max(0.,.36-de)*.54;
    float horiz=exp(-pow(p.x/halfW,2.)),vert=exp(-pow(de/.25,1.42))*smoothstep(.37,.015,de);
    float wave=pow(.5+.5*cos(r*86.+uTime*1.85+sway*18.),1.32);
    return clamp(pow(max(0.,horiz*vert*(.04+1.24*wave)),.86)*.96,0.,1.);
  }
  if(uSurfScene==19){
    vec2 rp=mat2(.898,.438,-.438,.898)*p;
    float hA=0.,hB=0.;
    for(int s=0;s<2;s++){
      vec2 q=s==0?rp:-rp+vec2(.1,0.);
      float tt=uTime*.55+float(s)*1.35,m=smoothstep(.09,.24,q.y);
      if(m>.001){
        float fl=.072*sin(q.x*3.5-tt*1.05)+.042*cos(q.x*6.+tt*.78)+(sNoise(vec2(q.x*2.2-tt*.36,q.y*2.1+1.7))-.5)*.088;
        float y1=.27+fl,y2=.44+fl*.84+.038*sin(q.x*4.8+tt*1.25);
        float c1=.72+.38*(.5+.5*sin(q.x*3.4-tt*1.35+.4)),c2=.66+.42*(.5+.5*cos(q.x*4.1+tt*.95));
        float v=clamp((exp(-pow((q.y-y1)/.056,2.))*c1+exp(-pow((q.y-y2)/.068,2.))*c2*.94)*m,0.,1.);
        if(s==0)hA=v;else hB=v;
      }
    }
    return clamp(max(hA,hB),0.,1.);
  }
  if(uSurfScene==20){
    float tt=uTime*.28;
    vec2 tp=mat2(.966,.259,-.259,.966)*p;
    vec2 c1=vec2(-.08+sin(tt*.62)*.055,-.28+cos(tt*.46)*.024);
    vec2 c2=vec2(.36+cos(tt*.54)*.055,.37+sin(tt*.52)*.024);
    float dy1=(tp.y-c1.y)+.42*pow(tp.x-c1.x,2.),d1sq=pow((tp.x-c1.x)/.44,2.)+pow(dy1/.21,2.);
    float h1=exp(-d1sq*1.75)*smoothstep(1.85,.42,d1sq)*(.08+1.1*pow(.5+.5*cos(dy1*48.-uTime*1.25),1.32));
    float dy2=(tp.y-c2.y)+.42*pow(tp.x-c2.x,2.),d2sq=pow((tp.x-c2.x)/.44,2.)+pow(dy2/.21,2.);
    float h2=exp(-d2sq*1.75)*smoothstep(1.85,.42,d2sq)*(.08+1.1*pow(.5+.5*cos(dy2*48.+uTime*1.1),1.32));
    return clamp(max(h1,h2),0.,1.);
  }
  return 0.;
}`;

export const FIELD_SURFACE_BODY = `
vec4 evalSurface(vec2 frag){
  vec4 c=(uSurface<=2||uSurface>=7)?drawAt(frag):vec4(0.);
  vec2 fc=vec2(frag.x,uResolution.y-frag.y);
  vec2 uv=frag/max(vec2(1.),uResolution);
  float aspect=uResolution.x/max(1.,uResolution.y);
  vec4 su=sampleSurfUnder(frag);
  float cellTone=su.r;
  float clearMapVig=su.g;
  float signedDelta=(su.b-.5)*2.;
  float fxAmt=su.a;
  float wake=clamp(max(abs(signedDelta),fxAmt),0.,1.);
  float rawVal=0.;
  if(uSurfScene==0){
    vec2 s=uv*uSurfSourceMap.xy+uSurfSourceMap.zw;
    bool inside=!(s.x<0.||s.y<0.||s.x>1.||s.y>1.);
    rawVal=inside?dot(sampleSurfCubic(uSurfSource,s).rgb,vec3(.2126,.7152,.0722)):0.;
  } else if(uSurfScene==3){
    rawVal=cellTone;
  } else {
    rawVal=generatedSurf(uv,aspect);
  }
  if(uSurfScene!=3){
    float tv=rawVal;
    if(uSurfTone.w>.5)tv=1.-tv;
    tv=clamp((tv-.5)*uSurfTone.y+.5+uSurfTone.x,0.,1.);
    rawVal=pow(tv,1./max(.1,uSurfTone.z));
  }
  float pxClear=uSurfClearMapOn>0.?(1.-textureLod(uSurfClearMap,uv,0.).r*uSurfClearMapOn):1.;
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
  float baseCalm=calm*min(clearMapVig,pxClear);
  float effDelta=signedDelta<0.?signedDelta:signedDelta*.78;
  float val=uSurfScene==3
    ?clamp(rawVal+pulseAdd*mix(calm,1.,uSurfClearInfo.z),0.,1.)
    :clamp(rawVal*baseCalm+(effDelta+pulseAdd)*mix(baseCalm,1.,uSurfClearInfo.z),0.,1.);
  float ridge=clamp(length(vec2(dFdx(val),dFdy(val)))*max(2.5,uPitch.y*.48),0.,1.);
  vec3 ground=uRampCount>1.5?uRamp[0]:vec3(.102,.102,.110);
  vec3 peak=uRampCount>1.5?rampAt(1.):vec3(.96);
  float tCol=clamp(val,0.,1.);
  vec3 palCol=uRampCount>1.5?rampAt(tCol):mix(ground,peak,tCol);
  vec3 fxCol=fxAmt>.005?sampleSurfInk(frag):palCol;
  float fxMix=clamp(fxAmt*1.15,0.,1.);
  palCol=mix(palCol,fxCol,fxMix);
  if(uSurface==1){
    vec3 bg=surfThermalGrain(ground,fc,uSurfaceInfo.y,uSurfaceInfo.x,.042);
    vec3 gCol=uRampCount>1.5?mix(rampAt(clamp(tCol*1.06+.10,.14,1.)),peak,clamp(ridge*.24+wake*.35,0.,.55)):mix(c.rgb,peak,clamp(wake*.35,0.,.55));
    gCol=mix(gCol,fxCol,fxMix);
    float vis=smoothstep(.02,.12,val+wake*.45+c.a*.25);
    return vec4(mix(bg,gCol,clamp(c.a*1.15,0.,1.)*vis),1.);
  } else if(uSurface==2){
    vec3 base=mix(palCol,peak,clamp(ridge*.20+wake*.26,0.,.45)*smoothstep(.08,.55,val));
    base=surfThermalGrain(base,fc,uSurfaceInfo.y,uSurfaceInfo.x,.045);
    vec3 rInk=uRampCount>1.5?mix(rampAt(clamp(tCol+.22,.25,1.)),peak,smoothstep(.42,.92,tCol)*.62):peak;
    rInk=mix(rInk,fxCol,fxMix);
    float mask=clamp(c.a*smoothstep(.09,.44,val+ridge*.28+wake*.42),0.,1.);
    return vec4(mix(base,rInk,mask*.88),1.);
  } else if(uSurface==3){
    vec3 base=mix(palCol,peak,clamp(ridge*.18+wake*.24,0.,.42)*smoothstep(.10,.60,val));
    return vec4(surfThermalGrain(base,fc,uSurfaceInfo.y,uSurfaceInfo.x,.082),1.);
  } else if(uSurface==4){
    vec3 base=mix(palCol,peak,clamp(ridge*.24+wake*.28,0.,.50)*smoothstep(.10,.62,val));
    return vec4(surfThermalGrain(base,fc,uSurfaceInfo.y,uSurfaceInfo.x,.012),1.);
  } else if(uSurface==5){
    float pitch=max(1.5,uPitch.y/max(1.,uSurfaceInfo.y)*.22);
    vec2 px=fc/max(1.,uSurfaceInfo.y);
    float b=bayer8(ivec2(floor(px/pitch)));
    vec3 col=uRampCount>1.5?rampQuant(tCol,b):mix(ground,peak,step(b,tCol));
    return vec4(mix(col,fxCol,fxMix*.85),1.);
  } else if(uSurface==6){
    float pitch=max(4.,uPitch.y/max(1.,uSurfaceInfo.y)*.62);
    vec2 px=fc/max(1.,uSurfaceInfo.y);
    float c45=.70710678;
    vec2 rot=mat2(c45,-c45,c45,c45)*px;
    float r=length(fract(rot/pitch)-.5);
    float rad=sqrt(clamp(tCol,0.,.96))*.50;
    float dotMask=smoothstep(rad+.06,rad-.06,r)*smoothstep(.03,.12,tCol);
    vec3 inkCol=uRampCount>1.5?rampAt(clamp(tCol*.92+.16,.18,1.)):peak;
    inkCol=mix(inkCol,fxCol,fxMix);
    return vec4(mix(ground,inkCol,dotMask),1.);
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
    vec2 orbitPos=vec2(.5+cos(lTime)*.28,.36+sin(lTime*.72)*.18);
    vec2 lightPos=mix(orbitPos,uSurfPointer.xy,clamp(uSurfPointer.z,0.,1.));
    vec3 V=normalize(vec3((.5-uv.x)*.35,(.5-uv.y)*.35,1.));
    vec3 L1=normalize(vec3((lightPos.x-uv.x)*2.2,(lightPos.y-uv.y)*2.2,.68));
    vec3 L2=normalize(vec3(-.72,-.48,.50));
    float shaped=pow(clamp(val,0.,1.),.85);
    float gMask=clamp(c.a*1.15,0.,1.);
    vec3 basePal=uRampCount>1.5?palCol:mix(mix(vec3(.22,.24,.28),vec3(.96,.97,1.),shaped),fxCol,fxMix);
    if(uSurface==7){
      // 7: Liquid Mercury Chrome — molten sculpted silver capsules + studio softbox reflections + laser-etched glyphs
      float beadRad=mix(.36,.96,smoothstep(.04,.56,shaped));
      vec2 bp=pCell/max(.25,beadRad);
      float beadM=1.-smoothstep(.86,1.02,length(bp*vec2(1.,.88)));
      float presence=smoothstep(.018,.095,shaped+ridge*.22);
      float molten=clamp(max(beadM,smoothstep(.20,.62,shaped)*.98),0.,1.)*presence;
      vec3 N=normalize(Nmacro*.85+normalize(vec3(bp*.78*beadM,1.))*mix(.65,.26,smoothstep(.35,.85,shaped)));
      vec3 R=reflect(-V,N);
      float fres=pow(1.-max(.02,dot(N,V)),3.4);
      float strip1=smoothstep(.58,.94,R.y)*smoothstep(.58,.08,abs(R.x-.16));
      float strip2=smoothstep(.50,.92,dot(normalize(R),normalize(vec3(-.68,.44,.58))));
      float horz=exp(-abs(R.y+.06)*12.)*(.45+.55*abs(R.x));
      float cSat=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
      vec3 chromeTint=mix(vec3(.90,.93,.99),basePal,.22+fxMix*.45);
      chromeTint=mix(chromeTint,normalize(c.rgb+.001)*1.45,smoothstep(.08,.38,cSat)*.72);
      vec3 env=(mix(vec3(.04,.045,.058),vec3(.20,.22,.26),clamp(R.y*.5+.5,0.,1.))+vec3(1.25)*strip1*.95+vec3(1.08,1.05,1.)*strip2*.85+vec3(.94,.97,1.)*horz*.42)*chromeTint;
      float spec1=pow(max(0.,dot(N,normalize(V+L1))),42.)*1.55;
      float spec2=pow(max(0.,dot(N,normalize(V+L2))),22.)*.58;
      vec3 metal=env*(.35+1.25*shaped)+vec3(1.)*spec1*(.38+.85*shaped)+vec3(.74,.86,1.)*spec2+vec3(.96,.98,1.)*fres*.62*shaped;
      vec3 etched=mix(metal*.26,vec3(1.,.99,.98)*(.75+.50*shaped),smoothstep(.52,.92,shaped));
      vec3 body=mix(metal,etched,gMask*.65)+vec3(1.)*gMask*fres*.35;
      vec3 bg=vec3(.018,.020,.026)+env*.55*gMask*smoothstep(.02,.18,shaped+ridge*.25);
      return vec4(clamp(mix(bg,body,molten),0.,1.),1.);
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
      return vec4(clamp(mix(vec3(.015,.018,.028)+core*.14,tile,pres),0.,1.),1.);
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
      gold=mix(gold,fxCol,fxMix*.55);
      float plateCov=pillMask*smoothstep(.34,.74,shaped);
      float glyphCov=gMask*smoothstep(.04,.22,shaped+ridge*.28+wake*.30);
      vec3 plateInt=mix(gold,gold*.42+gHot*.20,gMask*.56);
      vec3 stamped=mix(paper,plateInt,plateCov*.92);
      stamped=mix(stamped,gold,glyphCov*(1.-plateCov*.65));
      return vec4(clamp(stamped,0.,1.),1.);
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
      return vec4(clamp(mix(vec3(.018,.020,.028)+bed,glCol,gMask*smoothstep(.02,.14,shaped+ridge*.25)),0.,1.),1.);
    }
  }
  return c;
}`;

