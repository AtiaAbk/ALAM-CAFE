"use client";

import React, { useEffect, useRef } from "react";

const STEAM_CONFIG = {
  src: "/images/hero-reference-bg.jpg",
  // Coordinates in 1600x830 hero-reference-bg.jpg UV space (0..1, y down)
  center: [0.712, 0.425] as const,
  radius: [0.088, 0.165] as const,
  vFade: [0.23, 0.30, 0.47, 0.538] as const,
  rimY: 0.538,
  topY: 0.25,
  period: 5.0,
  rise: 0.125,
  curl: 0.055,
  curlSpeed: 0.55,
  sway: 0.003,
};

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
    if (!gl) return; // Fallback: static photo steam remains visible

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reduce = Boolean(mq?.matches);

    const vs =
      "attribute vec2 p;varying vec2 vUv;void main(){vUv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
    const fs = [
      "precision highp float;varying vec2 vUv;uniform sampler2D uTex;uniform float uTime;",
      "uniform vec2 uC,uR;uniform vec4 uV;uniform vec2 uRim;uniform vec4 uK;",
      "uniform float uSway;",
      "float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
      "float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);",
      " return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}",
      "float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}",
      "vec2 flow(vec2 uv,float ph){",
      " float h=smoothstep(uRim.x,uRim.y,uv.y);",
      " float rise=ph*uK.y*(.25+.75*h)*h;",
      " vec2 q=uv*vec2(14.,5.5)+vec2(0.,uTime*uK.w);",
      " float nx=fbm(q)-.5, ny=fbm(q+7.3)-.5;",
      " float sw=sin(uTime*.8+uv.y*9.)*uSway;",
      " return vec2((nx*uK.z+sw)*h, rise+ny*.035*h);}",
      "void main(){",
      " float t=uTime/uK.x; float pa=fract(t), pb=fract(t+.5);",
      " vec2 uvA=vUv+flow(vUv,pa); uvA.y=min(uvA.y,uRim.x-.002);",
      " vec2 uvB=vUv+flow(vUv,pb); uvB.y=min(uvB.y,uRim.x-.002);",
      " vec3 A=texture2D(uTex,uvA).rgb;",
      " vec3 B=texture2D(uTex,uvB).rgb;",
      " float wa=1.-abs(2.*pa-1.);",
      " vec3 col=mix(B,A,wa);",
      " float m=1.-smoothstep(.42,1.,length((vUv-uC)/uR));",
      " m*=smoothstep(uV.x,uV.y,vUv.y)*(1.-smoothstep(uV.z,uV.w,vUv.y));",
      " gl_FragColor=vec4(col*m,m);}",
    ].join("\n");

    const compileShader = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };

    const vert = compileShader(gl.VERTEX_SHADER, vs);
    const frag = compileShader(gl.FRAGMENT_SHADER, fs);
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
    gl.uniform2fv(U("uC"), STEAM_CONFIG.center);
    gl.uniform2fv(U("uR"), STEAM_CONFIG.radius);
    gl.uniform4fv(U("uV"), STEAM_CONFIG.vFade);
    gl.uniform2f(U("uRim"), STEAM_CONFIG.rimY, STEAM_CONFIG.topY);
    gl.uniform4f(
      U("uK"),
      STEAM_CONFIG.period,
      STEAM_CONFIG.rise,
      STEAM_CONFIG.curl,
      STEAM_CONFIG.curlSpeed
    );
    gl.uniform1f(U("uSway"), STEAM_CONFIG.sway);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const resize = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * d));
      canvas.height = Math.max(1, Math.round(r.height * d));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    let disposed = false;
    let rafId = 0;
    let visible = true;
    const t0 = performance.now();

    const img = new Image();
    img.crossOrigin = "anonymous";
    let tex: WebGLTexture | null = null;

    const renderFrame = (now: number) => {
      if (disposed) return;
      if (visible && tex) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const w = window as Window & { __steamT?: number };
        const t = reduce ? 0 : w.__steamT != null ? w.__steamT : (now - t0) / 1000;
        gl.uniform1f(U("uTime"), t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (!reduce) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    img.onload = () => {
      if (disposed) return;
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      rafId = window.requestAnimationFrame(renderFrame);
    };
    img.src = STEAM_CONFIG.src;

    let io: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      });
      io.observe(canvas);
    }

    const onReduceChange = (ev: MediaQueryListEvent) => {
      reduce = ev.matches;
      if (!reduce && tex) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else if (reduce && tex) {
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
