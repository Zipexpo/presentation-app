'use client';

import { AlphaVideo } from '@/components/home/AlphaVideo';
import { Reveal } from '@/components/home/Reveal';

/**
 * The presenter from the video, left of the sections under the hero, her open hand towards them. She
 * stays in view while they scroll by: from 1024px in a column of her own, on smaller screens in the
 * lower left corner (see .home-tour in src/app/home.css).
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
