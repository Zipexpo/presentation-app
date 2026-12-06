'use client';

import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { AlphaVideo } from '@/components/home/AlphaVideo';
import { HomeActions } from '@/components/home/HomeActions';

/*
 * The illustration (public/landing/backdrop.webp, 1672 × 941) is shown whole. Everything that moves
 * is a layer on top of it. Positions are percentages of the picture, so each glow stays on its
 * doodle at every screen size.
 */

/** Soft halos that pulse over the picture's stars, hearts, tick bubble and upload cloud. */
const GLOWS = [
  { x: 29.3, y: 14.0, size: 7, tone: 'sun', delay: 0 },
  { x: 31.0, y: 83.8, size: 6.5, tone: 'sun', delay: 1.3 },
  { x: 60.9, y: 80.2, size: 6.5, tone: 'sun', delay: 2.4 },
  { x: 3.6, y: 64.9, size: 6.5, tone: 'rose', delay: 0.7 },
  { x: 83.0, y: 63.1, size: 6, tone: 'rose', delay: 1.9 },
  { x: 67.9, y: 10.4, size: 7.5, tone: 'sky', delay: 2.9 },
  { x: 86.8, y: 40.3, size: 8.5, tone: 'sky', delay: 3.5 },
];

/** Little hearts rising from the picture's two hearts. */
const HEARTS = [
  { x: 83.0, y: 61.5, delay: 0.6, drift: -1 },
  { x: 83.6, y: 61.5, delay: 2.4, drift: 1 },
  { x: 82.4, y: 61.5, delay: 4.1, drift: -0.5 },
  { x: 3.6, y: 63.2, delay: 1.5, drift: 1 },
  { x: 4.2, y: 63.2, delay: 3.6, drift: 0.5 },
];

/** Twinkles in the empty parts of the picture. */
const SPARKLES = [
  { x: 35.5, y: 24, size: 1.5, tone: 'sun', delay: 0.4, dur: 3.4 },
  { x: 62.5, y: 21, size: 1.1, tone: 'sky', delay: 1.6, dur: 3.9 },
  { x: 24.5, y: 47, size: 1.2, tone: 'rose', delay: 0.9, dur: 4.2 },
  { x: 76.5, y: 47, size: 1.5, tone: 'sun', delay: 2.2, dur: 3.6 },
  { x: 12.5, y: 34, size: 1, tone: 'sky', delay: 3.1, dur: 4.4 },
  { x: 91.5, y: 31, size: 1.1, tone: 'rose', delay: 1.1, dur: 3.8 },
  { x: 57.5, y: 52, size: 1.3, tone: 'sun', delay: 0.2, dur: 2.9 },
  { x: 60.5, y: 45, size: 0.8, tone: 'sky', delay: 1.4, dur: 2.7 },
  { x: 36, y: 63, size: 1, tone: 'rose', delay: 2.7, dur: 4 },
  { x: 49, y: 4.5, size: 0.9, tone: 'sun', delay: 3.4, dur: 3.3 },
];

const SPARKLE_PATH = 'M12 0C12.9 6.6 17.4 11.1 24 12 17.4 12.9 12.9 17.4 12 24 11.1 17.4 6.6 12.9 0 12 6.6 11.1 11.1 6.6 12 0Z';
const HEART_PATH =
  'M12 21.3C6.4 17.1 2 13.4 2 8.6 2 5.6 4.3 3.3 7.2 3.3c1.9 0 3.6 1 4.8 2.6 1.2-1.6 2.9-2.6 4.8-2.6 2.9 0 5.2 2.3 5.2 5.3 0 4.8-4.4 8.5-10 12.7Z';

export function HomeHero() {
  const heroRef = useRef(null);

  // The picture drifts a little with the mouse, the sparkles a little more.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return undefined;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reduceMotion) return undefined;

    let frame = 0;
    let x = 0;
    let y = 0;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const apply = () => {
      frame = 0;
      hero.style.setProperty('--px', x.toFixed(3));
      hero.style.setProperty('--py', y.toFixed(3));
    };
    const onMove = (event) => {
      const box = hero.getBoundingClientRect();
      x = clamp(((event.clientX - box.left) / box.width) * 2 - 1);
      y = clamp(((event.clientY - box.top) / box.height) * 2 - 1);
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      x = 0;
      y = 0;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    hero.addEventListener('pointermove', onMove);
    hero.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <section ref={heroRef} className="home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <p className="home-chip home-rise" style={{ '--d': '0.05s' }}>
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Lên lịch · Nộp bài · Chấm điểm trực tiếp
        </p>
        <h1 id="home-title" className="home-title home-rise" style={{ '--d': '0.15s' }}>
          Thuyết trình trên lớp,{' '}
          <span className="home-gradient-text home-underlined">
            gọn gàng
            <svg className="home-squiggle" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true">
              <path d="M3 13C40 5 80 4 110 9s60 9 87-4" pathLength="100" />
            </svg>
          </span>{' '}
          <span className="home-gradient-text">từ đầu đến cuối</span>
        </h1>
        <p className="home-lead home-rise" style={{ '--d': '0.28s' }}>
          Quản lý chủ đề, bài nộp, buổi thuyết trình, nhận xét và chấm điểm của sinh viên ở cùng một nơi.
        </p>
        <HomeActions className="home-rise mt-7" style={{ '--d': '0.4s' }} />
      </div>

      <div className="home-hero-art" aria-hidden="true">
        <div className="home-hero-paper">
          <div className="home-hero-stage">
            <div className="home-hero-layer home-hero-picture">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/landing/backdrop.webp"
                alt=""
                width={1672}
                height={941}
                fetchPriority="high"
                draggable={false}
                className="home-hero-backdrop"
              />
              {GLOWS.map((g) => (
                <span
                  key={`${g.x}-${g.y}`}
                  className={`home-glow is-${g.tone}`}
                  style={{ left: `${g.x}%`, top: `${g.y}%`, width: `${g.size}%`, '--d': `${g.delay}s` }}
                />
              ))}
              {HEARTS.map((h) => (
                <svg
                  key={`${h.x}-${h.delay}`}
                  className="home-heart"
                  viewBox="0 0 24 24"
                  style={{ left: `${h.x}%`, top: `${h.y}%`, '--d': `${h.delay}s`, '--drift': h.drift }}
                >
                  <path d={HEART_PATH} />
                </svg>
              ))}
            </div>
            <div className="home-hero-layer home-hero-twinkles">
              {SPARKLES.map((s) => (
                <svg
                  key={`${s.x}-${s.y}`}
                  className={`home-sparkle is-${s.tone}`}
                  viewBox="0 0 24 24"
                  style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.size}%`, '--d': `${s.delay}s`, '--t': `${s.dur}s` }}
                >
                  <path d={SPARKLE_PATH} />
                </svg>
              ))}
            </div>
          </div>
        </div>

        <div className="home-presenter">
          <div className="home-presenter-inner">
            <span className="home-presenter-shadow" />
            <AlphaVideo
              src="/landing/presenter.mp4"
              poster="/landing/presenter.webp"
              width={336}
              height={704}
              className="h-full w-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
