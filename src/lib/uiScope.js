/**
 * The presenter screen and the student's live view keep their original look; every other page
 * gets the PresentX glass theme. The theme hangs off <html data-ui="app">, and its styles are all
 * written under that attribute (see globals.css), so these two pages never see them.
 */
export const LEGACY_UI_PREFIXES = ['/presentation/', '/student/live/'];

export function isLegacyUiPath(pathname) {
  return LEGACY_UI_PREFIXES.some((prefix) => (pathname || '').startsWith(prefix));
}

/** Runs in <head> before the first paint, so a legacy page never flashes the new theme. */
export const UI_SCOPE_SCRIPT = `(function(){try{var p=location.pathname,l=${JSON.stringify(
  LEGACY_UI_PREFIXES
)};for(var i=0;i<l.length;i++){if(p.indexOf(l[i])===0){var d=document.documentElement;d.removeAttribute('data-ui');d.lang='en';return}}}catch(e){}})();`;
