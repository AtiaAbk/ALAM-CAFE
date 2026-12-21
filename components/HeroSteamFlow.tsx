"use client";

import React, { useEffect, useRef } from "react";

const STEAM_CONFIG = {
  // Exact UV measured from 1600x830 hero-reference-bg.jpg:
  // Cup rim top: y=390 (0.470), latte heart cleft: x=1131 (0.7069), y=408 (0.4916)
  origin: [0.7069, 0.494] as const,
  topY: 0.08,
};

// Iterated domain-warped simplex fluid shader: produces authentic photographic
// coffee steam (broad gossamer base across the cup center, natural S-plume,
// asymmetric folded-sheet silky ridges + fine turbulent micro-curls, no sine tubes).
const FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uOrigin;
uniform float uTopY;
uniform float uAspect;

// 2D Simplex noise (Ashima / Gustavson) - isotropic, zero grid artifacts
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec2 mod289(vec2 x){return x-floor(x*(1./289.))*289.;}
vec3 permute(vec3 x){return mod289(((x*34.)+1.)*x);}
float snoise(vec2 v){
  const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);
  vec2 i=floor(v+dot(v,C.yy));
  vec2 x0=v-i+dot(i,C.xx);
  vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);
  vec4 x12=x0.xyxy+C.xxzz;
  x12.xy-=i1;
  i=mod289(i);
  vec3 p=permute(permute(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));
  vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.);
  m=m*m; m=m*m;
  vec3 x=2.*fract(p*C.www)-1.;
  vec3 h=abs(x)-.5;
  vec3 ox=floor(x+.5);
  vec3 a0=x-ox;
  m*=1.79284291400159-.85373472095314*(a0*a0+h*h);
  vec3 g;
  g.x=a0.x*x0.x+h.x*x0.y;
  g.yz=a0.yz*x12.xz+h.yz*x12.yw;
  return 130.*dot(m,g);
}

// Smooth 2-octave FBM for large, graceful laminar air currents (zero crinkles/grain)
float fbm2(vec2 p){
  mat2 rot=mat2(.80,.60,-.60,.80);
  float v=.65*(snoise(p)*.5+.5);
  p=rot*p*1.95+vec2(1.7,9.2);
  v+=.35*(snoise(p)*.5+.5);
  return v;
}

// Soft 3-octave FBM for velvety volumetric mist
float fbm3(vec2 p){
  mat2 rot=mat2(.80,.60,-.60,.80);
  float v=.54*(snoise(p)*.5+.5);
  p=rot*p*1.95+vec2(2.3,7.1);
  v+=.30*(snoise(p)*.5+.5);
  p=rot*p*1.98+vec2(5.1,3.4);
  v+=.16*(snoise(p)*.5+.5);
  return v;
}

// Smooth folded-sheet smoke ribbon: sharpens near the cup, diffuses softly aloft
float silkFold(vec2 p, float sharpness){
  float n=1.-abs(snoise(p));
  return pow(clamp(n,0.,1.), sharpness);
}

void main(){
  float ht=(uOrigin.y-vUv.y)/(uOrigin.y-uTopY);
  float x=vUv.x-uOrigin.x;
  if(ht<=0.||ht>=1.||abs(x)>.16){gl_FragColor=vec4(0.);return;}

  // Slow, calm buoyant advection
  float t=uTime*.26;

  // Reference S-curve spine:
  // gentle lift over coffee heart -> soft left belly -> graceful rightward sweep aloft
  float belly=-.017*sin(smoothstep(.02,.52,ht)*3.14159);
  float sweep=.040*pow(max(ht-.16,0.)/.84,1.22);
  float sway=sin(ht*2.8-t*1.05)*.007*smoothstep(.06,.75,ht);
  float spine=belly+sweep+sway;

  // Plume envelope: generously broad across coffee center, slight laminar waist, wide diffused top
  float waist=1.-.14*sin(smoothstep(0.,.30,ht)*3.14159);
  float halfW=(.042+ht*.052)*waist;
  float dx=(x-spine)/halfW;

  // Low-frequency flow coordinates + subtle 3-octave organic micro-waviness (never ruler-straight)
  vec2 p=vec2((x-spine)*uAspect*4.1, ht*1.65-t*1.20);

  vec2 q=vec2(
    fbm2(p*.85+vec2(0.,-t*.28))-.5,
    fbm2(p*.85+vec2(5.2,1.3-t*.24))-.5
  );
  float curlGrow=.36+.76*smoothstep(.02,.82,ht);
  vec2 r=vec2(
    fbm3(p*1.22+1.25*q*curlGrow+vec2(1.7,9.2-t*.36))-.5,
    fbm3(p*1.22+1.25*q*curlGrow+vec2(8.3,2.8-t*.30))-.5
  );

  // Streamline coordinate w1 & companion stream w2 (prevents empty troughs at any timestamp)
  vec2 w1=vec2(
    p.x + (q.x*1.05 + r.x*.58)*curlGrow,
    p.y + (q.y*.48 + r.y*.28)*curlGrow
  );
  vec2 q2=vec2(
    fbm2(p*.92+vec2(3.8,6.1-t*.34))-.5,
    fbm2(p*.92+vec2(8.4,2.7-t*.29))-.5
  );
  vec2 w2=vec2(
    p.x + (q2.x*1.02 - r.x*.48)*curlGrow,
    p.y*1.06 - t*.22 + q2.y*.45*curlGrow
  );

  // Organically undulating outer boundary (billowing left curl + right wisps, never a cone)
  float dEnv=dx+(q.x*.52+q2.x*.32+r.x*.36)*(.34+.46*ht);
  float env=exp(-dEnv*dEnv*1.28)*smoothstep(1.48,.30,abs(dEnv));

  // Optical diffusion: crisp fibrous rays near the cup, progressively softer higher up
  float sharp=mix(2.4,1.18,smoothstep(.05,.84,ht));

  // Layer 1: Steady warm translucent inner volume (dual-stream so lower S-belly stays full)
  float b1=fbm3(w1*.92+vec2(0.,-t*.16));
  float b2=fbm3(w2*.96+vec2(4.1,-t*.20));
  float bodyNoise=mix(b1,b2,.48);
  float coreBody=smoothstep(.20,.74,bodyNoise)*exp(-dEnv*dEnv*.88);

  // Layer 2: Intertwined dual-stream silky folded smoke sheets
  vec2 sUv1=vec2(w1.x*1.32, w1.y*.48);
  vec2 sUv2=vec2(w2.x*1.58, w2.y*.54)+vec2(3.7,1.9);
  vec2 sUv3=vec2(w1.x*2.35+r.x*.35, w1.y*.66-t*.20)+vec2(7.1,4.3);
  float f1=silkFold(sUv1, sharp);
  float f2=silkFold(sUv2, sharp*1.05);
  float f3=silkFold(sUv3, sharp*1.12);
  float a1=smoothstep(.18,.74,fbm2(sUv1*.65+vec2(2.1,-t*.14)));
  float a2=smoothstep(.18,.74,fbm2(sUv2*.62+vec2(6.4,-t*.18)));
  float sheets=f1*(.48+.52*a1)*.48 + f2*(.48+.52*a2)*.44 + f3*.30;

  // Layer 3: Fine organic hair-like steam fibers curving with both sheets (never straight tubes)
  float fibFade=1.-smoothstep(.42,.94,ht);
  float fib1=silkFold(vec2(w1.x*4.4+r.x*.42, w1.y*.56-t*.22)+vec2(1.3,4.8), 2.1);
  float fib2=silkFold(vec2(w2.x*5.2-r.x*.38, w2.y*.62-t*.26)+vec2(5.4,2.9), 2.2);
  float fib3=silkFold(vec2(w1.x*7.8+q2.x*.45, w1.y*.74-t*.30)+vec2(8.2,1.5), 2.3);
  float fibMask=smoothstep(.22,.72,bodyNoise*.55+(f1+f2)*.28);
  float fibers=(fib1*.32 + fib2*.28 + fib3*.20*fibFade)*fibMask;

  // Layer 4: Broad delicate vapor lifting across the coffee surface (left rim curl + heart + right)
  float baseWave=silkFold(vec2((x-spine*.3)*uAspect*6.8+q.x*.85+r.x*.4, ht*1.05-t*1.05), 1.9);
  float baseWave2=silkFold(vec2((x-spine*.2)*uAspect*4.5-q2.x*.75, ht*.90-t*.88)+vec2(2.7,1.1), 1.7);
  float baseMist=(.36+.40*baseWave+.34*baseWave2)*(1.-smoothstep(.08,.42,ht))*exp(-dx*dx*.88)*.42;

  // Soft airy dissipation in upper half so steam thins and vanishes organically
  float upperDisperse=mix(1., smoothstep(.24,.76,bodyNoise*.65+(f1+f2)*.22), smoothstep(.28,.92,ht));
  float density=(coreBody*.32 + sheets*.52 + fibers*.82 + baseMist*.72)*upperDisperse;

  // Vertical lifecycle: delicate & airy near coffee surface, softly fading upward
  float rimIn=smoothstep(0.,.055,ht);
  float topOut=pow(clamp(1.-ht,0.,1.),1.32)*(1.-smoothstep(.68,1.,ht));
  float alpha=clamp(density*env*rimIn*topOut*.76,0.,.38);

  // Warm golden-cream palette matching the reference coffee steam
  vec3 warmMist=vec3(.92,.76,.60);
  vec3 warmCream=vec3(.99,.93,.85);
  vec3 col=mix(warmMist,warmCream,smoothstep(.03,.34,alpha));

  gl_FragColor=vec4(col*alpha,alpha);
}`;

export function HeroSteamFlow() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      premultipliedAlpha: true,
      alpha: true,
      antialias: false,
    });
    if (!gl) return;

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reduce = Boolean(mq?.matches);

    const vs =
      "attribute vec2 p;varying vec2 vUv;void main(){vUv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";

    const compileShader = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };

    const vert = compileShader(gl.VERTEX_SHADER, vs);
    const frag = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const prog = gl.createProgram();
    if (!vert || !frag || !prog) return;

    gl.attachShader(prog, vert);
    gl.attachShader(prog, frag);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = (name: string) => gl.getUniformLocation(prog, name);
    const uTimeLoc = U("uTime");
    const uAspectLoc = U("uAspect");
    gl.uniform2f(U("uOrigin"), STEAM_CONFIG.origin[0], STEAM_CONFIG.origin[1]);
    gl.uniform1f(U("uTopY"), STEAM_CONFIG.topY);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const resize = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * d));
      canvas.height = Math.max(1, Math.round(r.height * d));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(uAspectLoc, r.height > 0 ? r.width / r.height : 1);
    };
    resize();
    window.addEventListener("resize", resize);

    let disposed = false;
    let rafId = 0;
    let visible = true;
    const t0 = performance.now();

    const renderFrame = (now: number) => {
      if (disposed) return;
      if (visible) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const w = window as Window & { __steamT?: number };
        const t = reduce ? 0 : w.__steamT != null ? w.__steamT : (now - t0) / 1000;
        gl.uniform1f(uTimeLoc, t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (!reduce) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    let io: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      });
      io.observe(canvas);
    }

    const onReduceChange = (ev: MediaQueryListEvent) => {
      reduce = ev.matches;
      if (!reduce) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        renderFrame(performance.now());
      }
    };
    mq?.addEventListener?.("change", onReduceChange);

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      mq?.removeEventListener?.("change", onReduceChange);
      io?.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[3] block h-full w-full"
    />
  );
}
