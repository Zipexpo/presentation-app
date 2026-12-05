// Teachers may format rubric descriptions with a little HTML. Those descriptions are shown to
// students and guests, so only plain formatting tags survive, with no attributes: no scripts,
// event handlers, links, images or styles.

const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR', 'P', 'UL', 'OL', 'LI', 'SPAN', 'DIV', 'SMALL', 'SUB', 'SUP', 'MARK', 'CODE']);
// Removed together with their content; any other tag is unwrapped and keeps its text.
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH', 'LINK', 'META', 'BASE', 'TITLE', 'HEAD', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'PICTURE', 'CANVAS']);

const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function clean(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 1) {
      if (DROP.has(child.tagName)) {
        child.remove();
        continue;
      }
      clean(child);
      if (KEEP.has(child.tagName)) {
        for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
      } else {
        child.replaceWith(...child.childNodes);
      }
    } else if (child.nodeType !== 3) {
      child.remove(); // comments, processing instructions
    }
  }
}

/** Safe HTML for dangerouslySetInnerHTML. Without a DOM (server render) it returns the text only. */
export function sanitizeHtml(html) {
  const source = String(html ?? '');
  if (!/[<&]/.test(source)) return source;
  if (typeof DOMParser === 'undefined') return escapeText(source.replace(/<[^>]*>/g, ''));
  // A parsed document is inert: nothing in it runs or loads.
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${source}`, 'text/html');
  clean(doc.body);
  return doc.body.innerHTML;
}
