'use client';

import { AlphaVideo } from '@/components/home/AlphaVideo';
import { Reveal } from '@/components/home/Reveal';

/**
 * The presenter from the video, for the sections under the hero. On phones she stands above them;
 * from 1024px she stands to their left, her open hand towards them, and stays in view while they
 * scroll by (see .home-tour in src/app/home.css).
 */
export function HomePresenter() {
  return (
    <div className="home-host" aria-hidden="true">
      <Reveal className="home-host-figure">
        <span className="home-host-spot" />
        <span className="home-host-shadow" />
        <AlphaVideo
          src="/landing/presenter.mp4"
          poster="/landing/presenter.webp"
          width={336}
          height={704}
          className="h-full w-full"
        />
      </Reveal>
    </div>
  );
}
