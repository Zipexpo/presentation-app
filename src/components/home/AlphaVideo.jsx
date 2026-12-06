'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/*
 * A looping video with a transparent background, in every browser.
 *
 * Each frame of `src` is stacked: the picture on top (keyed over black, so premultiplied) and its
 * transparency as grey underneath. A WebGL shader joins the two halves. Safari plays VP9 but not its
 * alpha channel, and HEVC with alpha can only be encoded on a Mac, so this H.264 file is the one
 * format that is transparent everywhere (https://jakearchibald.com/2024/video-with-transparency/).
 *
 * `poster` (a transparent still of the first frame) shows until the first frame is drawn. It stays
 * when the visitor asks for reduced motion or Save-Data, without WebGL, or when autoplay is refused
 * (iOS Low Power Mode).
 */

const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D u_frame;
varying vec2 v_uv;
void main() {
  vec3 color = texture2D(u_frame, vec2(v_uv.x, v_uv.y * 0.5)).rgb;
  float alpha = texture2D(u_frame, vec2(v_uv.x, 0.5 + v_uv.y * 0.5)).r;
  // Premultiplied, so no pixel may be brighter than its alpha (compression noise around the edges).
  gl_FragColor = vec4(min(color, vec3(alpha)), alpha);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
  return shader;
}

/** A WebGL context set up to draw stacked frames, or null without WebGL. */
function createRenderer(canvas) {
  const options = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' };
  const gl = canvas.getContext('webgl', options);
  if (!gl) return null;
  try {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link');
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return gl;
  } catch {
    return null;
  }
}

/** Draws the current frame; false while the video has no frame yet. */
function drawFrame(gl, video) {
  const width = video.videoWidth;
  const height = Math.floor(video.videoHeight / 2);
  if (!width || !height) return false;
  const { canvas } = gl;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  return true;
}

export function AlphaVideo({ src, poster, width, height, className }) {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!box || !canvas || !video) return undefined;
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      navigator.connection?.saveData
    ) {
      return undefined;
    }

    let gl = null;
    let started = false;
    let visible = false;
    let stopped = false;
    let shown = false;
    let frame = 0;
    let lastTime = -1;

    const tick = () => {
      frame = 0;
      if (!gl || stopped) return;
      if (video.readyState >= 2 && video.currentTime !== lastTime && drawFrame(gl, video)) {
        lastTime = video.currentTime;
        if (!shown) {
          shown = true;
          setDrawn(true);
        }
      }
      if (visible && !video.paused) frame = requestAnimationFrame(tick);
    };
    const run = () => {
      if (!frame && visible && !stopped) frame = requestAnimationFrame(tick);
    };
    const play = () => {
      if (gl && visible && !stopped && !document.hidden) video.play().catch(() => {});
    };

    // The file is only fetched once the box is near the screen and WebGL works.
    const start = () => {
      if (started) return;
      started = true;
      gl = createRenderer(canvas);
      if (!gl) return;
      video.muted = true;
      video.src = src;
      video.load();
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          start();
          play();
          run();
        } else {
          video.pause();
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(box);

    const onVisibility = () => (document.hidden ? video.pause() : play());
    const onContextLost = (event) => {
      event.preventDefault();
      stopped = true;
      video.pause();
      setDrawn(false);
    };
    video.addEventListener('playing', run);
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      stopped = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      video.removeEventListener('playing', run);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      video.pause();
      video.removeAttribute('src');
      video.load();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [src]);

  return (
    <div ref={boxRef} className={cn('relative', className)} style={{ aspectRatio: `${width} / ${height}` }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={poster}
        alt=""
        width={width}
        height={height}
        draggable={false}
        className={cn('absolute inset-0 h-full w-full select-none transition-opacity duration-500', drawn && 'opacity-0')}
      />
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className={cn('absolute inset-0 h-full w-full opacity-0 transition-opacity duration-500', drawn && 'opacity-100')}
      />
      {/* Not rendered: only the canvas shows its frames. play() is called from script, which Safari needs. */}
      <video ref={videoRef} muted playsInline loop preload="none" hidden />
    </div>
  );
}
