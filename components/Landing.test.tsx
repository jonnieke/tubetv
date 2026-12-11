import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LandingHero from './LandingHero';
import LandingCrossCta from './LandingCrossCta';
import LandingFooter from './LandingFooter';
import MicroDramaComingSoon from './MicroDramaComingSoon';
import ViewerWelcome from './ViewerWelcome';
import CreatorsLandingPage from './CreatorsLandingPage';
import type { Video } from '../types';

const video: Video = { id: 'real', title: 'Real catalogue title', category: 'Movies', author: 'Creator', description: 'Published synopsis', thumbnail: '/real.jpg', views: 10, duration: '24:00', isPremium: false };
describe('Landing presentation preserves the platform', () => {
  it('uses real hero metadata and retains playback and watch-later controls', () => {
    const html = renderToStaticMarkup(<LandingHero video={video} real saved={false} onPlay={() => {}} onSave={() => {}} count={2} index={0} onSelect={() => {}} />);
    expect(html).toContain('Real catalogue title');
    expect(html).toContain('Published synopsis');
    expect(html).toContain('Watch now');
    expect(html).toContain('Movie Info');
    expect(html).toContain('Watch later');
    expect(html).toContain('aria-label="Featured titles"');
    expect(html).toContain('Show featured title 2');
    expect(html).toContain('Previous featured title');
    expect(html).toContain('Next featured title');
    expect(html).not.toContain('A Nairobi Secret');
  });
  it('labels micro dramas as upcoming without inventing playable titles', () => {
    const html = renderToStaticMarkup(<MicroDramaComingSoon />);
    expect(html).toContain('COMING SOON');
    expect(html).toContain('No episodes have launched yet');
    expect(html).not.toContain('Watch episode');
  });
  it('keeps the home micro-drama feature compact and gives the dedicated page working alternatives', () => {
    const compact = renderToStaticMarkup(<MicroDramaComingSoon compact onExplore={() => {}} />);
    const dedicated = renderToStaticMarkup(<MicroDramaComingSoon onMovies={() => {}} onSeries={() => {}} />);
    expect(compact).toContain('micro-launch-compact');
    expect(compact).toContain('What are Micro Dramas?');
    expect(dedicated).toContain('Explore Movies');
    expect(dedicated).toContain('Explore Series');
    expect(dedicated).not.toContain('Watch episode');
  });
  it('keeps category and legal navigation in the footer', () => {
    const html = renderToStaticMarkup(<LandingFooter navigate={() => {}} />);
    for (const label of ['Movies', 'Series', 'Micro Dramas', 'Shorts', 'Education', 'Live']) expect(html).toContain(label);
    expect(html).toContain('href="/creators"');
    expect(html).toContain('href="/contact"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="mailto:pkariuki@onfonmedia.com"');
    expect(html).toContain('href="tel:+254703012000"');
  });
  it('offers optional onboarding without requiring an account', () => {
    const html = renderToStaticMarkup(<ViewerWelcome navigate={() => {}} />);
    expect(html).toContain('No account needed');
    expect(html).toContain('Skip introduction');
    expect(html).toContain('aria-expanded="false"');
  });

  it('renders high-visibility cross-CTAs between the Micro Dramas and Movies & Series landing pages', () => {
    const toCinema = renderToStaticMarkup(
      <LandingCrossCta target="cinema" previewVideos={[video]} totalCount={120} onSwitch={() => {}} />,
    );
    const toMicro = renderToStaticMarkup(
      <LandingCrossCta target="micro-dramas" previewVideos={[video]} totalCount={80} onSwitch={() => {}} />,
    );
    expect(toCinema).toContain('Want unlimited Movies &amp; Series? Click here!');
    expect(toCinema).toContain('Explore Movies &amp; Series');
    expect(toMicro).toContain('Want addictive Micro Dramas? Click here!');
    expect(toMicro).toContain('Explore Micro Dramas');
  });

  it('localizes landing pass badges for Kenya (M-Pesa) vs Diaspora (Apple Pay & Card) and indexes /movies in sitemap', () => {
    const keHero = renderToStaticMarkup(
      <LandingHero video={video} real saved={false} regionCode="KE" onPlay={() => {}} onSave={() => {}} count={1} index={0} onSelect={() => {}} />,
    );
    const usHero = renderToStaticMarkup(
      <LandingHero video={video} real saved={false} regionCode="US" onPlay={() => {}} onSave={() => {}} count={1} index={0} onSelect={() => {}} />,
    );
    const gbHero = renderToStaticMarkup(
      <LandingHero video={video} real saved={false} regionCode="GB" onPlay={() => {}} onSave={() => {}} count={1} index={0} onSelect={() => {}} />,
    );

    expect(keHero).toContain('Unlock all from KSh 10 via M-Pesa');
    expect(usHero).toContain('Unlock all from $2.99 · Apple Pay &amp; Card');
    expect(gbHero).toContain('Unlock all from £2.49 · Apple Pay &amp; Card');

    const sitemapSource = readFileSync(new URL('../api/sitemap.ts', import.meta.url), 'utf8');
    expect(sitemapSource).toContain('${siteUrl}/movies');

    const pwaSource = readFileSync(new URL('./PWAInstallBanner.tsx', import.meta.url), 'utf8');
    expect(pwaSource).toContain('bottom-[calc(4.75rem+env(safe-area-inset-bottom))]');
    expect(pwaSource).toContain('tubetv:open-install-guide');

    const cssSource = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    expect(cssSource).toContain('html[data-theme="light"]');
  });

  it('renders the /creators partner recruitment page and ships valid Android TWA assetlinks', () => {
    const html = renderToStaticMarkup(
      <CreatorsLandingPage onBackHome={() => {}} onOpenPortal={() => {}} />,
    );
    expect(html).toContain('Get Paid via M-Pesa Every Month');
    expect(html).toContain('Submit Your Film or Series');
    expect(html).toContain('Vertical Micro Dramas (9:16)');

    const assetlinks = JSON.parse(
      readFileSync(new URL('../public/.well-known/assetlinks.json', import.meta.url), 'utf8'),
    );
    expect(assetlinks[0]?.target?.package_name).toBe('ke.co.tube.twa');
  });
});
