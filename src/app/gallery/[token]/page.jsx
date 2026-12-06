import { GalleryPage } from '@/components/gallery/GalleryPage';

// A topic's Phòng trưng bày (src/lib/gallery.js), open to anyone with the link. It shows students'
// names and work: search engines are asked to stay out, and the sites it embeds (Drive, YouTube…)
// get this site's address at most, never the link with its token.
export const metadata = {
  title: 'Phòng trưng bày · PresentX',
  robots: { index: false, follow: false },
  referrer: 'strict-origin-when-cross-origin',
};

export default async function GalleryRoute({ params }) {
  const { token } = await params;
  return <GalleryPage token={token} />;
}
