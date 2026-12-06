import { showLabel } from '@/lib/submissionLabels';

/**
 * Phòng trưng bày: a public page, /gallery/<token>, that shows one material of every group of a
 * topic side by side, like a poster session. The topic's owner turns it on and picks the material
 * on the topic page; anyone with the link can look. It is off until turned on, and a new token
 * makes the old link stop working.
 *
 * Used by the Topic model, the teacher's and the public API and both pages, so nothing here may
 * need the server.
 */

/** The materials a gallery can show, and the project field each one is kept in. */
export const GALLERY_MATERIALS = {
  presentation: { field: 'presentationLink', type: 'presentation', labelKey: 'presentation', fallback: 'Slide thuyết trình' },
  video: { field: 'videoLink', type: 'video', labelKey: 'video', fallback: 'Video demo' },
  thumbnail: { field: 'thumbnailUrl', type: 'image', labelKey: 'thumbnail', fallback: 'Ảnh bìa' },
  sourceCode: { field: 'sourceCodeLink', type: 'code', labelKey: 'sourceCode', fallback: 'Mã nguồn' },
  // Several links a group named itself; the gallery shows the first and lists the others.
  materials: { field: 'additionalMaterials', type: null, labelKey: 'materials', fallback: 'Tài liệu bổ sung' },
  // One of the teacher's own items ("Mục tự thêm": poster, báo cáo…), by its name, `resourceLabel`.
  // A project keeps the answer under the same name in `resources`.
  resource: { field: 'resources', type: null },
};

export const GALLERY_MATERIAL_KINDS = Object.keys(GALLERY_MATERIALS);
export const DEFAULT_GALLERY_MATERIAL = 'presentation';

/** A gallery token: URL-safe characters only. The teacher's API makes 22 (128 random bits). */
export const GALLERY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

// Kinds of link a material can declare. Anything else is treated as a plain link.
const KNOWN_TYPES = new Set(['url', 'pdf', 'image', 'video', 'presentation', 'document', 'code']);
const cleanType = (type) => (KNOWN_TYPES.has(type) ? type : null);

/** The gallery settings of a topic, with the defaults filled in. */
export function gallerySettings(topic) {
  const g = topic?.gallery || {};
  const material = GALLERY_MATERIAL_KINDS.includes(g.material) ? g.material : DEFAULT_GALLERY_MATERIAL;
  return {
    enabled: g.enabled === true,
    token: typeof g.token === 'string' && g.token ? g.token : null,
    material,
    resourceLabel: material === 'resource' && typeof g.resourceLabel === 'string' ? g.resourceLabel : '',
  };
}

/** One string per choice, for a <select>: 'presentation', or 'resource:Poster'. */
export const materialKey = ({ material, resourceLabel }) => (material === 'resource' ? `resource:${resourceLabel}` : material);

/** What the gallery calls the material it shows, and the kind of link it expects. */
export function galleryMaterialInfo(topic, settings = gallerySettings(topic)) {
  if (settings.material === 'resource') {
    const requirement = (topic?.resourceRequirements || []).find((r) => r?.label === settings.resourceLabel);
    return { label: settings.resourceLabel || 'Tài liệu', type: cleanType(requirement?.type) || 'url' };
  }
  const def = GALLERY_MATERIALS[settings.material] || GALLERY_MATERIALS[DEFAULT_GALLERY_MATERIAL];
  return { label: showLabel(topic?.submissionConfig?.labels?.[def.labelKey], def.fallback), type: def.type };
}

/**
 * What the teacher can pick: the teacher's own items first (a poster is the usual reason for a
 * gallery), then the built-in ones. An item chosen earlier that has since been renamed or removed
 * stays in the list, marked `missing`, so the choice on screen is the one saved.
 */
export function galleryOptions(topic, settings = gallerySettings(topic)) {
  const own = [];
  const seen = new Set();
  for (const requirement of topic?.resourceRequirements || []) {
    const label = typeof requirement?.label === 'string' ? requirement.label : '';
    if (!label.trim() || seen.has(label)) continue;
    seen.add(label);
    own.push({ material: 'resource', resourceLabel: label, label, group: 'own' });
  }
  if (settings.material === 'resource' && settings.resourceLabel && !seen.has(settings.resourceLabel)) {
    own.push({ material: 'resource', resourceLabel: settings.resourceLabel, label: settings.resourceLabel, group: 'own', missing: true });
  }
  const builtIn = ['presentation', 'video', 'thumbnail', 'sourceCode', 'materials'].map((material) => ({
    material,
    resourceLabel: '',
    label: galleryMaterialInfo(topic, { material }).label,
    group: 'builtIn',
  }));
  return [...own, ...builtIn].map((option) => ({ ...option, key: materialKey(option) }));
}

/**
 * A link that is safe to show and embed: http(s) only, so a "javascript:" link a student typed can
 * never run on the public page. A link pasted without its scheme ("drive.google.com/…") counts.
 * Returns the normalised URL, or null.
 */
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (!text || text.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text.replace(/^\/+/, '')}`;
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // "https://abc" is a word typed in the field, not a link.
    if (!url.hostname.includes('.')) return null;
    return url.href;
  } catch {
    return null;
  }
}

const sameName = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLocaleLowerCase('vi') === b.trim().toLocaleLowerCase('vi');

/**
 * The links a project shows in the gallery, each { label, url, type }: empty when the group has
 * not handed the material in. `settings` needs `material` and, for a teacher's item, `resourceLabel`.
 */
export function galleryItems(project, settings) {
  if (!project || !settings) return [];
  const { material, resourceLabel } = settings;

  if (material === 'materials') {
    return (Array.isArray(project.additionalMaterials) ? project.additionalMaterials : [])
      .map((m) => ({ label: typeof m?.label === 'string' ? m.label.trim().slice(0, 200) : '', url: safeHttpUrl(m?.url), type: null }))
      .filter((item) => item.url);
  }

  if (material === 'resource') {
    const resources = Array.isArray(project.resources) ? project.resources : [];
    // The form saves the item's name as it was when the group submitted: an exact match first, then
    // one that differs only in case or spacing.
    const resource = resources.find((r) => r?.label === resourceLabel) || resources.find((r) => sameName(r?.label, resourceLabel));
    const url = safeHttpUrl(resource?.url);
    return url ? [{ label: '', url, type: cleanType(resource.type) }] : [];
  }

  const def = GALLERY_MATERIALS[material];
  if (!def) return [];
  const url = safeHttpUrl(project[def.field]);
  return url ? [{ label: '', url, type: def.type }] : [];
}
