import { getEmbedUrl, getLinkType } from '@/lib/utils';

/**
 * How the public gallery (src/lib/gallery.js) shows one link a group handed in.
 *
 * `describeMaterial` sorts a link into a picture, an embedded page (Drive, Docs, Slides, YouTube,
 * Canva, PDF…), a video file, or a card with the link (source code, any other site). The grid shows
 * a picture whenever there is a cheap one (Drive's thumbnail, YouTube's still) rather than one live
 * viewer per group; the large view embeds the real thing.
 *
 * Each view tries its `attempts` in order and moves on when one fails to load: a Drive file that is
 * not shared publicly has no thumbnail, so its tile falls back to the Drive viewer, which then says
 * that access is needed. The card is always last.
 */

const parse = (url) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

const ID = /^[\w-]{10,}$/;

/** The file id in a Drive, Docs, Sheets or Slides link, or in a picture link made from one. */
export function driveFileId(url) {
  const u = parse(url);
  if (!u) return null;
  // Image links the app saves from Drive (getGoogleDriveDirectLink): lh3.googleusercontent.com/d/ID
  if (u.hostname === 'lh3.googleusercontent.com') return u.pathname.match(/^\/d\/([\w-]{10,})/)?.[1] ?? null;
  if (u.hostname !== 'drive.google.com' && u.hostname !== 'docs.google.com') return null;
  // A folder, or a published copy (/d/e/2PACX…) whose id is not the file's.
  if (u.pathname.includes('/folders/') || u.pathname.includes('/d/e/')) return null;
  const inPath = u.pathname.match(/\/d\/([\w-]{10,})/)?.[1];
  if (inPath) return inPath;
  const id = u.searchParams.get('id'); // open?id=…, uc?id=…
  return id && ID.test(id) ? id : null;
}

/** The id of a Drive folder link, which Drive can show as a grid of its files. */
export function driveFolderId(url) {
  const u = parse(url);
  if (!u || u.hostname !== 'drive.google.com') return null;
  const inPath = u.pathname.match(/\/folders\/([\w-]{10,})/)?.[1];
  if (inPath) return inPath;
  if (/^\/(embedded)?folderview/.test(u.pathname)) {
    const id = u.searchParams.get('id');
    return id && ID.test(id) ? id : null;
  }
  return null;
}

/** The video id of a YouTube link: watch?v=, youtu.be/, /shorts/, /live/, /embed/. */
export function youTubeId(url) {
  const u = parse(url);
  if (!u) return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)?.[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

const IMAGE_PATH = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const VIDEO_PATH = /\.(mp4|webm|ogg|mov|m4v)$/i;
const PDF_PATH = /\.pdf$/i;

function looksLikeImage(u) {
  if (u.hostname === 'lh3.googleusercontent.com') return true;
  if (u.hostname === 'res.cloudinary.com' && u.pathname.includes('/image/upload/')) return !/\.pdf$/i.test(u.pathname);
  return IMAGE_PATH.test(u.pathname);
}

// Docs, Sheets and Slides have their own viewers; every other Drive file has Drive's.
function googleViewer(u, fileId) {
  const editor = u.hostname === 'docs.google.com' && u.pathname.match(/^\/(document|presentation|spreadsheets)\/d\//)?.[1];
  if (editor === 'presentation') return `https://docs.google.com/presentation/d/${fileId}/embed?start=false&loop=false&delayms=3000`;
  if (editor) return `https://docs.google.com/${editor}/d/${fileId}/preview`;
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

// Viewers of these sites are embedded as they are. A page from any other site goes in a sandbox
// that keeps it from taking over the gallery (no navigating the whole tab away).
const KNOWN_VIEWERS = /(^|\.)(google\.com|youtube\.com|youtube-nocookie\.com|vimeo\.com|canva\.com|sharepoint\.com|onedrive\.live\.com)$/;
export const FRAME_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation';

const SITE_NAMES = [
  [/(^|\.)drive\.google\.com$/, 'Google Drive'],
  [/(^|\.)docs\.google\.com$/, 'Google Docs'],
  [/(^|\.)googleusercontent\.com$/, 'Google Drive'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)vimeo\.com$/, 'Vimeo'],
  [/(^|\.)canva\.com$/, 'Canva'],
  [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)gitlab\.com$/, 'GitLab'],
  [/(^|\.)(sharepoint\.com|onedrive\.live\.com|1drv\.ms)$/, 'OneDrive'],
  [/(^|\.)figma\.com$/, 'Figma'],
];

function siteName(hostname) {
  const host = hostname.replace(/^www\./, '');
  return SITE_NAMES.find(([re]) => re.test(host))?.[1] ?? host;
}

/** "owner/repo", or the path of a link, short enough for a card. */
function shortPath(u) {
  let path = u.pathname.replace(/\/+$/, '');
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep it encoded
  }
  path = path.replace(/^\//, '');
  return path.length > 60 ? `${path.slice(0, 57)}…` : path;
}

/**
 * How to show `item` ({ url, type }): null for a link that cannot be read (the API only sends
 * http(s) links). `type` is what the teacher's item expects ('image', 'pdf'…), or nothing/'url' to
 * go by the link itself.
 */
export function describeMaterial(item) {
  const u = parse(item?.url);
  if (!u || (u.protocol !== 'https:' && u.protocol !== 'http:')) return null;
  const url = u.href;
  const declared = item.type && item.type !== 'url' ? item.type : null;
  // A PDF file is shown as one whatever the item asked for: posters are often handed in as PDFs.
  const type = PDF_PATH.test(u.pathname) ? 'pdf' : declared || getLinkType(url);
  const base = { url, site: siteName(u.hostname), path: shortPath(u), tile: [], full: [], embed: null, videoFile: null, trusted: true, cover: false };

  const yt = youTubeId(url);
  if (yt) {
    return { ...base, kind: 'embed', video: true, cover: true, tile: [`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`], embed: `https://www.youtube.com/embed/${yt}?rel=0` };
  }

  const imageish = type === 'image' || looksLikeImage(u);
  const fileId = driveFileId(url);
  if (fileId) {
    const thumbnail = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`;
    const viewer = googleViewer(u, fileId);
    if (imageish) {
      const direct = `https://lh3.googleusercontent.com/d/${fileId}`;
      return { ...base, kind: 'image', tile: [thumbnail, direct], full: [direct, thumbnail], embed: viewer };
    }
    return { ...base, kind: 'embed', video: type === 'video', tile: [thumbnail], embed: viewer };
  }

  const folderId = driveFolderId(url);
  if (folderId) return { ...base, kind: 'embed', folder: true, embed: `https://drive.google.com/embeddedfolderview?id=${folderId}#grid` };

  if (imageish) {
    // A picture item that turns out to be a design page (Canva, say) is shown through the site's
    // viewer. A picture that simply fails to load gets the card, not a frame of the same error.
    const page = parse(getEmbedUrl(url, 'presentation'));
    const viewer = page && page.href !== url ? page : null;
    return { ...base, kind: 'image', tile: [url], full: [url], embed: viewer?.href ?? null, trusted: viewer ? KNOWN_VIEWERS.test(viewer.hostname) : true };
  }
  if (VIDEO_PATH.test(u.pathname)) return { ...base, kind: 'video', video: true, videoFile: url };
  // Source code: a card. The online editor the presenter screen opens is far too heavy for a wall of tiles.
  if (type === 'code' || getLinkType(url) === 'code') return { ...base, kind: 'code' };

  const embed = getEmbedUrl(url, type);
  const embedUrl = embed && parse(embed);
  if (embedUrl) return { ...base, kind: 'embed', video: type === 'video', embed: embedUrl.href, trusted: KNOWN_VIEWERS.test(embedUrl.hostname) };
  return { ...base, kind: 'link' };
}

/** What a grid tile tries, in order. */
export function tileAttempts(media) {
  if (!media) return [{ type: 'card' }];
  return [
    ...media.tile.map((src) => ({ type: 'img', src })),
    ...(media.videoFile ? [{ type: 'video', src: media.videoFile }] : []),
    ...(media.embed ? [{ type: 'frame', src: media.embed }] : []),
    { type: 'card' },
  ];
}

/** What the large view tries, in order. */
export function fullAttempts(media) {
  if (!media) return [{ type: 'card' }];
  if (media.kind === 'image') {
    return [...media.full.map((src) => ({ type: 'img', src })), ...(media.embed ? [{ type: 'frame', src: media.embed }] : []), { type: 'card' }];
  }
  if (media.kind === 'video') return [{ type: 'video', src: media.videoFile }, { type: 'card' }];
  if (media.kind === 'embed') return [{ type: 'frame', src: media.embed }, { type: 'card' }];
  return [{ type: 'card' }];
}
