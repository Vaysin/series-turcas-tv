const BASE = "https://kaj.seriesturcastv.to";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const ROOT = new URL(BASE).hostname.split(".").slice(-2).join(".");

function log(message) {
  try {
    kino.log(String(message));
  } catch {
    // kino.log no disponible
  }
}

function decodeEntities(s = "") {
  return String(s)
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCharCode(Number(n))
    );
}

function textOnly(s = "") {
  return decodeEntities(
    String(s)
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  ).replace(/\s+/g, " ").trim();
}

function htmlToLines(html = "") {
  return decodeEntities(
    String(html)
      .replace(/<script\b[\s\S]*?<\/script>/gi, "\n")
      .replace(/<style\b[\s\S]*?<\/style>/gi, "\n")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split(/\r?\n/)
    .map(line => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function absoluteUrl(url, from = BASE) {
  if (!url) return "";

  try {
    return new URL(decodeEntities(url), from).href;
  } catch {
    return "";
  }
}

function isSiteUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === ROOT || host.endsWith("." + ROOT);
  } catch {
    return false;
  }
}

function attr(block, name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const quoted = new RegExp(
    "\\b" + escapedName + "\\s*=\\s*(['\"])(.*?)\\1",
    "i"
  );
  const mQuoted = String(block).match(quoted);
  if (mQuoted) return decodeEntities(mQuoted[2]);

  const unquoted = new RegExp(
    "\\b" + escapedName + "\\s*=\\s*([^\\s\"'>]+)",
    "i"
  );
  const mUnquoted = String(block).match(unquoted);
  return mUnquoted ? decodeEntities(mUnquoted[1]) : "";
}

function extractImage(img, pageUrl) {
  const candidates = [
    attr(img, "data-lazy-src"),
    attr(img, "data-src"),
    attr(img, "data-original"),
    attr(img, "data-echo"),
    attr(img, "data-lazy"),
    attr(img, "data-thumb"),
    attr(img, "data-bg"),
    attr(img, "data-background"),
    attr(img, "data-background-image"),
    attr(img, "data-lazy-srcset"),
    attr(img, "data-srcset"),
    attr(img, "srcset"),
    attr(img, "src")
  ];

  const style = attr(img, "style");
  const bg = style.match(
    /background-image\s*:\s*url\(['"]?([^'")]+)['"]?\)/i
  );

  if (bg) candidates.unshift(bg[1]);

  for (const candidate of candidates) {
    if (!candidate) continue;

    const value = candidate
      .split(",")[0]
      .trim()
      .split(/\s+/)[0];

    if (
      !value ||
      /^data:/i.test(value) ||
      /\.svg(?:\?|$)/i.test(value) ||
      /blank\.(?:gif|png)(?:\?|$)/i.test(value)
    ) {
      continue;
    }

    const imageUrl = absoluteUrl(value, pageUrl);

    if (/^https?:\/\//i.test(imageUrl)) {
      return imageUrl;
    }
  }
  return "";
}

function extractPosterFromHtml(fragment, pageUrl) {
  if (!fragment) return "";

  const mediaTags = fragment.match(/<(?:img|source)\b[^>]*>/gi) || [];
  for (const tag of mediaTags) {
    const img = extractImage(tag, pageUrl);
    if (img) return img;
  }

  const bgTags =
    fragment.match(
      /<[a-z0-9]+\b[^>]*(?:background-image|data-bg|data-background|data-thumb|data-src)[^>]*>/gi
    ) || [];

  for (const tag of bgTags) {
    const img = extractImage(tag, pageUrl);
    if (img) return img;
  }

  return "";
}

function findNearbyPoster(html, anchorIndex, pageUrl, href) {
  const windowStart = Math.max(0, anchorIndex - 1500);
  let before = html.slice(windowStart, anchorIndex);

  const boundaryMatch = before.match(
    /^[\s\S]*<\/(?:article|li|tr|figure|nav|header|footer)\b[^>]*>/i
  );
  if (boundaryMatch) {
    before = before.slice(boundaryMatch[0].length);
  }

  const otherLinkRe = /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>/gi;
  let lastOtherEnd = 0;
  let lm;
  while ((lm = otherLinkRe.exec(before)) !== null) {
    const otherHref = absoluteUrl(lm[2], pageUrl);
    if (otherHref && otherHref !== href) {
      lastOtherEnd = otherLinkRe.lastIndex;
    }
  }
  if (lastOtherEnd > 0) {
    before = before.slice(lastOtherEnd);
  }

  return extractPosterFromHtml(before, pageUrl);
}

function makePosterRef(posterUrl) {
  if (!posterUrl) return undefined;

  let clean = String(posterUrl).trim();
  if (!/^https?:\/\//i.test(clean)) return undefined;
  if (/^http:\/\//i.test(clean)) {
    clean = clean.replace(/^http:\/\//i, "https://");
  }

  let handle = clean.startsWith(BASE + "/")
    ? "p:" + clean.slice(BASE.length)
    : "u:" + clean;

  handle = handle.replace(/[\u0000-\u001F\u007F]/g, "");
  if (!handle || handle.length > 512) {
    return clean;
  }

  return { source: "plugin", handle };
}

function slugFrom(url) {
  try {
    const u = new URL(url);
    return (
      u.pathname.replace(/\/+$/, "").split("/").pop() ||
      u.hostname
    );
  } catch {
    return String(url).replace(/[^a-z0-9]+/gi, "-");
  }
}

function makeItem(
  url,
  title,
  poster = "",
  kind = "series",
  overview = ""
) {
  const ref = absoluteUrl(url);

  if (!ref || !isSiteUrl(ref)) return null;
  if (ref === BASE || ref === BASE + "/") return null;

  const cleanTitle = textOnly(title);
  if (!cleanTitle || cleanTitle.length < 2) return null;

  const imageUrl = poster ? absoluteUrl(poster, ref) : "";
  const posterRef = makePosterRef(imageUrl);

  return {
    id: slugFrom(ref),
    ref,
    title: cleanTitle,
    kind,
    poster: posterRef,
    backdrop: posterRef,
    overview: textOnly(overview) || undefined
  };
}

const NON_SERIES_SLUG =
  /^(home|series|series-subtituladas|series-audio|capitulos|capitulos-subtituladas|capitulos-audio|calendario|contacto|politicas-de-privacidad|terminos-y-condiciones|login|registro|buscar|sitemap_index\.xml|feed)$/i;

function extractItems(html, pageUrl = BASE, limit = 100) {
  const found = new Map();
  const pendingPosters = new Map();

  const linkRe =
    /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;

  let match;

  while (
    (match = linkRe.exec(html)) !== null &&
    found.size < limit
  ) {
    const href = absoluteUrl(match[2], pageUrl);

    if (!href || !isSiteUrl(href)) continue;

    let parsed;
    try {
      parsed = new URL(href);
    } catch {
      continue;
    }

    const path = parsed.pathname.replace(/\/+$/, "");
    const segments = path.split("/").filter(Boolean);

    if (segments.length !== 1) continue;

    const slug = segments[0];

    if (NON_SERIES_SLUG.test(slug)) continue;
    if (/capitulo|episodio|temporada/i.test(slug)) continue;

    const inner = match[3];

    let poster =
      extractPosterFromHtml(inner, pageUrl) ||
      findNearbyPoster(html, match.index, pageUrl, href);

    if (poster) {
      if (!pendingPosters.has(href)) {
        pendingPosters.set(href, poster);
      }
    } else {
      poster = pendingPosters.get(href) || "";
    }

    if (poster && found.has(href)) {
      const prev = found.get(href);
      if (!prev.poster) {
        const posterRef = makePosterRef(poster);
        found.set(href, {
          ...prev,
          poster: posterRef,
          backdrop: posterRef
        });
      }
    }

    const heading = inner.match(
      /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i
    );

    const imgMatch = inner.match(/<img\b[^>]*>/i);
    const openTag = match[0].slice(
      0,
      match[0].indexOf(">") + 1
    );

    const title =
      (heading && textOnly(heading[1])) ||
      attr(openTag, "title") ||
      (imgMatch && attr(imgMatch[0], "alt")) ||
      (imgMatch && attr(imgMatch[0], "title")) ||
      textOnly(inner);

    const item = makeItem(href, title, poster, "series");

    if (item) {
      const existing = found.get(item.ref);

      if (!existing) {
        found.set(item.ref, item);
      } else {
        found.set(item.ref, {
          ...existing,
          poster: existing.poster || item.poster,
          backdrop: existing.backdrop || item.backdrop,
          overview: existing.overview || item.overview,
          title:
            existing.title === "Ver ahora"
              ? item.title
              : existing.title
        });
      }
    }
  }

  return [...found.values()].slice(0, limit);
}

// Extractor para filas y páginas de capítulos recientes (/capitulos/, /capitulos-audio/, etc.).
function extractChapterItems(html, pageUrl = BASE, limit = 60) {
  const found = new Map();
  const pendingPosters = new Map();

  const linkRe =
    /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;

  let match;

  while (
    (match = linkRe.exec(html)) !== null &&
    found.size < limit
  ) {
    const href = absoluteUrl(match[2], pageUrl);
    if (!href || !isSiteUrl(href)) continue;

    let parsed;
    try {
      parsed = new URL(href);
    } catch {
      continue;
    }

    const path = parsed.pathname.replace(/\/+$/, "");
    const segments = path.split("/").filter(Boolean);
    if (!segments.length || segments.length > 2) continue;

    const slug = segments[segments.length - 1];
    if (NON_SERIES_SLUG.test(slug)) continue;
    if (!/(?:capitulo|episodio)/i.test(path)) continue;

    const inner = match[3];

    let poster =
      extractPosterFromHtml(inner, pageUrl) ||
      findNearbyPoster(html, match.index, pageUrl, href);

    if (poster) {
      if (!pendingPosters.has(href)) {
        pendingPosters.set(href, poster);
      }
    } else {
      poster = pendingPosters.get(href) || "";
    }

    if (poster && found.has(href)) {
      const prev = found.get(href);
      if (!prev.poster) {
        const posterRef = makePosterRef(poster);
        found.set(href, {
          ...prev,
          poster: posterRef,
          backdrop: posterRef
        });
      }
    }

    const heading = inner.match(
      /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i
    );
    const imgMatch = inner.match(/<img\b[^>]*>/i);
    const openTag = match[0].slice(
      0,
      match[0].indexOf(">") + 1
    );

    const title =
      (heading && textOnly(heading[1])) ||
      attr(openTag, "title") ||
      (imgMatch && attr(imgMatch[0], "alt")) ||
      (imgMatch && attr(imgMatch[0], "title")) ||
      textOnly(inner);

    // kind: "movie" permite reproducir el capítulo directamente con resolve(ref).
    const item = makeItem(href, title, poster, "movie");

    if (item) {
      const existing = found.get(item.ref);
      if (!existing) {
        found.set(item.ref, item);
      } else {
        found.set(item.ref, {
          ...existing,
          poster: existing.poster || item.poster,
          backdrop: existing.backdrop || item.backdrop,
          title:
            existing.title === "Ver ahora"
              ? item.title
              : existing.title
        });
      }
    }
  }

  return [...found.values()].slice(0, limit);
}

async function getPage(url) {
  const res = await kino.fetch(url, {
    headers: {
      "User-Agent": UA,
      "Referer": BASE + "/"
    }
  });

  log("GET " + url + " -> " + res.status);

  if (!res.ok) {
    throw new Error("No se pudo cargar el sitio (" + res.status + ")");
  }

  const html = await res.text();

  if (/just a moment|cf-challenge|attention required/i.test(html)) {
    log("Posible bloqueo de Cloudflare en " + url);
  }

  return html;
}

const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

function normalizeMime(contentType, imageUrl) {
  let mime = String(contentType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (mime === "image/jpg" || mime === "image/pjpeg") {
    mime = "image/jpeg";
  }

  if (IMAGE_MIMES.has(mime)) return mime;

  if (!mime || mime === "application/octet-stream") {
    if (/\.jpe?g(?:\?|$)/i.test(imageUrl)) return "image/jpeg";
    if (/\.png(?:\?|$)/i.test(imageUrl)) return "image/png";
    if (/\.webp(?:\?|$)/i.test(imageUrl)) return "image/webp";
  }

  return "";
}

export async function image({ handle }) {
  let targetUrl = "";

  if (typeof handle === "string") {
    if (handle.startsWith("p:")) {
      targetUrl = BASE + handle.slice(2);
    } else if (handle.startsWith("u:")) {
      targetUrl = handle.slice(2);
    } else if (/^https?:\/\//i.test(handle)) {
      targetUrl = handle;
    }
  }

  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    throw kino.error("not_found", "Handle de imagen inválido");
  }

  const res = await kino.fetch(targetUrl, {
    headers: {
      "User-Agent": UA,
      "Referer": BASE + "/",
      "Accept": "image/webp,image/png,image/jpeg,*/*;q=0.5"
    }
  });

  if (!res.ok) {
    throw kino.error("not_found", "Imagen HTTP " + res.status);
  }

  const contentType =
    res.headers?.["content-type"] ||
    res.headers?.["Content-Type"] ||
    "";

  const mime = normalizeMime(contentType, targetUrl);
  if (!mime) {
    throw kino.error("not_found", "MIME no soportado: " + contentType);
  }

  const bytes = String(res.base64()).replace(/\s+/g, "");
  if (!bytes) {
    throw kino.error("not_found", "Imagen vacía");
  }

  const padding = bytes.endsWith("==") ? 2 : bytes.endsWith("=") ? 1 : 0;
  const decodedSize = Math.floor((bytes.length * 3) / 4) - padding;

  if (decodedSize > 262144) {
    throw kino.error(
      "not_found",
      "Imagen supera 256 KB (" + decodedSize + " bytes)"
    );
  }

  return { bytes, mime };
}

export async function search(query) {
  const q =
    typeof query === "string"
      ? query
      : (query && (query.q || query.query)) || "";

  if (!q.trim()) return [];

  const url = BASE + "/?s=" + encodeURIComponent(q.trim());

  try {
    const html = await getPage(url);
    return extractItems(html, url, 60);
  } catch (error) {
    log("search error: " + String(error?.message || error));
    return [];
  }
}

export async function home() {
  try {
    const homeUrl = BASE + "/home/";
    const [homeHtml, chapHtml, seriesHtml] = await Promise.all([
      getPage(homeUrl),
      getPage(BASE + "/capitulos/").catch(() => ""),
      getPage(BASE + "/series/").catch(() => "")
    ]);

    const rows = [];

    const featured = extractItems(homeHtml, homeUrl, 40);
    if (featured.length) {
      rows.push({
        id: "series-destacadas",
        title: "Series destacadas",
        ref: "/series/",
        items: featured
      });
    }

    const latestChapters = chapHtml
      ? extractChapterItems(chapHtml, BASE + "/capitulos/", 20)
      : extractChapterItems(homeHtml, homeUrl, 20);

    if (latestChapters.length) {
      rows.push({
        id: "ultimos-capitulos",
        title: "Últimos capítulos",
        ref: "/capitulos/",
        items: latestChapters
      });
    }

    const seriesList = seriesHtml
      ? extractItems(seriesHtml, BASE + "/series/", 40)
      : [];

    if (seriesList.length) {
      rows.push({
        id: "lista-series",
        title: "Lista de series",
        ref: "/series/",
        items: seriesList
      });
    }

    return rows;
  } catch (error) {
    log("home error: " + String(error?.message || error));
    return [];
  }
}

export async function section({ tab }) {
  const tabs = [
    { id: "inicio", label: "Inicio" },
    { id: "series", label: "Series" },
    { id: "capitulos", label: "Capítulos" }
  ];

  const chosen = tabs.some(t => t.id === tab)
    ? tab
    : "inicio";

  try {
    if (chosen === "inicio") {
      const rows = await home();
      return { tabs, tab: chosen, rows };
    }

    const categoriesConfig =
      chosen === "series"
        ? [
            {
              id: "series-subtituladas",
              title: "Series subtituladas",
              ref: "/series-subtituladas/",
              chapterMode: false
            },
            {
              id: "series-audio",
              title: "Series en audio",
              ref: "/series-audio/",
              chapterMode: false
            }
          ]
        : [
            {
              id: "capitulos-subtitulados",
              title: "Capítulos subtitulados",
              ref: "/capitulos-subtituladas/",
              chapterMode: true
            },
            {
              id: "capitulos-audio",
              title: "Capítulos en audio",
              ref: "/capitulos-audio/",
              chapterMode: true
            }
          ];

    const rows = [];

    for (const category of categoriesConfig) {
      const url = new URL(category.ref, BASE).href;
      const html = await getPage(url);
      const items = category.chapterMode
        ? extractChapterItems(html, url, 60)
        : extractItems(html, url, 60);

      if (items.length) {
        rows.push({
          id: category.id,
          title: category.title,
          ref: category.ref,
          items
        });
      }
    }

    return { tabs, tab: chosen, rows };
  } catch (error) {
    log("section error: " + String(error?.message || error));
    return { tabs, tab: chosen, rows: [] };
  }
}

// Lee automáticamente géneros y años (2026-2008) desde el menú del sitio.
export async function categories() {
  try {
    const html = await getPage(BASE + "/");
    const menuArea =
      (html.match(/<header\b[\s\S]*?<\/header>/i) || [])[0] ||
      (html.match(/<nav\b[\s\S]*?<\/nav>/i) || [])[0] ||
      html.slice(0, 35000);

    const linkRe = /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
    const genres = [];
    const years = [];
    const seen = new Set();

    let match;
    while ((match = linkRe.exec(menuArea)) !== null) {
      const href = absoluteUrl(match[2], BASE);
      if (!href || !isSiteUrl(href)) continue;

      let parsed;
      try {
        parsed = new URL(href);
      } catch {
        continue;
      }

      const path = parsed.pathname.replace(/\/+$/, "");
      if (!path || seen.has(path)) continue;

      const segments = path.split("/").filter(Boolean);
      if (segments.length !== 2) continue;

      const prefix = segments[0].toLowerCase();
      const slug = segments[1];
      const label = textOnly(match[3]);

      if (/^(?:wp-|feed|page)/i.test(prefix)) continue;

      if (/^(19\d{2}|20[0-3]\d)$/.test(slug)) {
        const y = Number(slug);
        if (y >= 2008 && y <= 2030) {
          seen.add(path);
          years.push({
            id: "year-" + slug,
            title: "Año " + slug,
            ref: path + "/"
          });
        }
        continue;
      }

      if (/(?:gener|genre|categor|tema)/i.test(prefix) && label) {
        seen.add(path);
        genres.push({
          id: "genre-" + slug,
          title: label,
          ref: path + "/"
        });
      }
    }

    years.sort((a, b) => b.title.localeCompare(a.title));

    log(
      "categories detectadas -> géneros=" + genres.length +
      " años=" + years.length
    );

    return [...genres, ...years];
  } catch (error) {
    log("categories error: " + String(error?.message || error));
    return [];
  }
}

export async function browse(ref, cursor) {
  let url;

  try {
    const target =
      typeof ref === "string" && ref
        ? ref
        : "/series/";

    url = new URL(target, BASE);

    if (!isSiteUrl(url.href)) {
      url = new URL("/series/", BASE);
    }
  } catch {
    url = new URL("/series/", BASE);
  }

  const page = Math.max(
    1,
    parseInt(cursor || "1", 10) || 1
  );

  let pageUrl = url.href;

  if (page > 1) {
    const basePath = url.pathname
      .replace(/\/page\/\d+\/?$/, "")
      .replace(/\/+$/, "");

    pageUrl = new URL(basePath + "/page/" + page + "/", BASE).href;
  }

  try {
    const html = await getPage(pageUrl);
    const isChapterList = /capitulos/i.test(url.pathname);
    const items = isChapterList
      ? extractChapterItems(html, pageUrl, 60)
      : extractItems(html, pageUrl, 60);

    return {
      items,
      next: items.length >= 16 ? String(page + 1) : null
    };
  } catch (error) {
    log("browse error: " + String(error?.message || error));

    if (page > 1) {
      return { items: [], next: null };
    }

    throw error;
  }
}

function extractSeriesDetails(html, title) {
  const metaDescMatch = html.match(
    /<meta\b(?=[^>]*\b(?:name|property)\s*=\s*["'](?:description|og:description)["'])[^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*>/i
  );
  const fallbackOverview = metaDescMatch
    ? decodeEntities(metaDescMatch[1]).trim()
    : "";

  // Recortar alrededor del h1 y antes del listado de episodios si existe.
  const h1Index = html.search(/<h1\b/i);
  const epIndex = html.search(/class\s*=\s*["'][^"']*\bepisod\b/i);
  const sliceStart = h1Index >= 0 ? h1Index : 0;
  const sliceEnd =
    epIndex > sliceStart ? epIndex : Math.min(html.length, sliceStart + 30000);

  const lines = htmlToLines(html.slice(sliceStart, sliceEnd));

  const info = {
    spanishTitle: "",
    translation: "",
    country: "",
    genres: [],
    year: undefined,
    actors: "",
    status: ""
  };

  const synopsisParts = [];
  let reachedMeta = false;

  for (const line of lines) {
    if (/^Serie\s*:/i.test(line)) {
      reachedMeta = true;
      continue;
    }

    let m;
    if ((m = line.match(/^En\s+Espa[nñ]ol\s*:\s*(.+)/i))) {
      reachedMeta = true;
      if (!/^N\/A$/i.test(m[1].trim())) info.spanishTitle = m[1].trim();
      continue;
    }
    if ((m = line.match(/^Tipo\s+de\s+Traducci[oó]n\s*:\s*(.+)/i))) {
      reachedMeta = true;
      if (!/^N\/A$/i.test(m[1].trim())) info.translation = m[1].trim();
      continue;
    }
    if ((m = line.match(/^Pa[ií]s\s*:\s*(.+)/i))) {
      reachedMeta = true;
      if (!/^N\/A$/i.test(m[1].trim())) info.country = m[1].trim();
      continue;
    }
    if ((m = line.match(/^G[eé]neros?\s*:\s*(.+)/i))) {
      reachedMeta = true;
      info.genres = m[1]
        .split(",")
        .map(g => g.trim())
        .filter(g => g && !/^N\/A$/i.test(g));
      continue;
    }
    if ((m = line.match(/^A[nñ]o\s*:\s*(\d{4})/i))) {
      reachedMeta = true;
      info.year = parseInt(m[1], 10);
      continue;
    }
    if ((m = line.match(/^Actores\s*:\s*(.+)/i))) {
      reachedMeta = true;
      if (!/^N\/A$/i.test(m[1].trim())) info.actors = m[1].trim();
      continue;
    }
    if ((m = line.match(/^(?:Status|Estado)\s*:\s*(.+)/i))) {
      reachedMeta = true;
      if (!/^N\/A$/i.test(m[1].trim())) info.status = m[1].trim();
      continue;
    }
    if (/^(?:Director|Calidad|Duraci[oó]n)\s*:/i.test(line)) {
      reachedMeta = true;
      continue;
    }

    if (reachedMeta) continue;
    if (title && line.toLowerCase() === title.toLowerCase()) continue;
    if (/^(?:HD|SD|N\/A|\d+\s*min|\s)+$/i.test(line)) continue;
    if (/^(?:Cap[ií]tulos|Temporada|Ver\s+ahora)/i.test(line)) break;

    if (line.length >= 45 && !/copyright|pol[ií]ticas|t[eé]rminos/i.test(line)) {
      synopsisParts.push(line);
    }
  }

  const synopsis = synopsisParts.join("\n\n") || fallbackOverview;
  const extra = [];
  if (info.spanishTitle) extra.push("En español: " + info.spanishTitle);
  if (info.translation) extra.push("Traducción: " + info.translation);
  if (info.country) extra.push("País: " + info.country);
  if (info.status) extra.push("Estado: " + info.status);
  if (info.actors) extra.push("Reparto: " + info.actors);

  const overview = [synopsis, extra.join("\n")].filter(Boolean).join("\n\n");

  return {
    overview: overview || undefined,
    year: info.year,
    genres: info.genres.length ? info.genres : undefined
  };
}

export async function episodes(ref) {
  const url = absoluteUrl(ref);

  if (!url || !isSiteUrl(url) || url === BASE + "/") {
    throw new Error("Referencia de serie no válida");
  }

  const html = await getPage(url);

  const titleMatch = html.match(
    /<h1\b[^>]*>([\s\S]*?)<\/h1>/i
  );

  const title = titleMatch
    ? textOnly(titleMatch[1])
    : textOnly(url.split("/").filter(Boolean).pop());

  const imageTags = html.match(/<meta\b[^>]*>/gi) || [];

  let posterUrl = "";

  for (const tag of imageTags) {
    const property = attr(tag, "property").toLowerCase();
    const name = attr(tag, "name").toLowerCase();

    if (
      property === "og:image" ||
      name === "twitter:image"
    ) {
      const content = attr(tag, "content");

      if (content) {
        posterUrl = absoluteUrl(content, url);
        if (posterUrl) break;
      }
    }
  }

  if (!posterUrl) {
    const images = html.match(/<img\b[^>]*>/gi) || [];

    for (const img of images) {
      posterUrl = extractImage(img, url);
      if (posterUrl) break;
    }
  }

  const posterRef = makePosterRef(posterUrl);
  const details = extractSeriesDetails(html, title);

  const series = {
    title,
    overview: details.overview,
    year: details.year,
    genres: details.genres,
    poster: posterRef,
    backdrop: posterRef
  };

  const episodeList = [];
  const seen = new Set();

  const linkRe =
    /<a\b(?=[^>]*class\s*=\s*["'][^"']*\bepisod\b[^"']*["'])[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;

  let match;
  let currentSeason = 1;

  while ((match = linkRe.exec(html)) !== null) {
    const episodeUrl = absoluteUrl(match[2], url);
    const label = textOnly(match[3]);

    if (
      !episodeUrl ||
      !isSiteUrl(episodeUrl) ||
      episodeUrl === url
    ) {
      continue;
    }

    const numberMatch = label.match(
      /(?:cap[ií]tulo|episodio|episode)[^\d]{0,12}(\d+)/i
    );

    if (!numberMatch) continue;

    const seasonMatch = label.match(/temporada\s*(\d+)/i);

    if (seasonMatch) {
      currentSeason = parseInt(seasonMatch[1], 10);
    }

    if (seen.has(episodeUrl)) continue;
    seen.add(episodeUrl);

    const number = parseInt(numberMatch[1], 10);

    const shownLabel = label
      .replace(/\s*temporada\s*\d+/i, "")
      .replace(/\s*FINAL\s*/i, "")
      .trim();

    episodeList.push({
      id: slugFrom(episodeUrl),
      ref: episodeUrl,
      title: shownLabel || "Capítulo " + number,
      season: currentSeason,
      number
    });
  }

  episodeList.sort((a, b) => a.number - b.number);

  log("episodes: " + episodeList.length + " capítulos en " + url);

  if (!episodeList.length) {
    episodeList.push({
      id: slugFrom(url),
      ref: url,
      title: title || "Abrir contenido",
      season: 1,
      number: 1
    });
  }

  return {
    series,
    episodes: episodeList
  };
}

function extractEmbeds(html, pageUrl) {
  const out = new Set();
  const re =
    /<iframe\b[^>]*?\b(?:data-lazy-src|data-src|src)\s*=\s*(["'])(.*?)\1/gi;
  let m;

  while ((m = re.exec(html)) !== null) {
    const u = absoluteUrl(m[2], pageUrl);
    if (/^https?:/i.test(u)) out.add(u);
  }

  return [...out];
}

async function tryCapture(target) {
  try {
    const captured = await kino.browser.capture(target);
    const media = captured?.media?.find(
      item => item && typeof item.url === "string" && item.url
    );

    if (media) {
      return {
        url: media.url,
        headers: media.headers || {}
      };
    }
  } catch (error) {
    log(
      "capture falló (" + target + "): " +
      String(error?.message || error)
    );
  }

  return null;
}

export async function resolve(ref) {
  const url = absoluteUrl(ref);

  if (!url || !isSiteUrl(url)) {
    throw new Error("Referencia no válida");
  }

  let result = await tryCapture(url);
  if (result) return result;

  const html = await getPage(url);
  const embeds = extractEmbeds(html, url);

  log(
    "iframes encontrados: " + embeds.length +
    (embeds.length ? " -> " + embeds.join(" | ") : "")
  );

  for (const embed of embeds.slice(0, 5)) {
    result = await tryCapture(embed);
    if (result) return result;
  }

  const direct = html.match(
    /https?:\/\/[^"'<>\\\s]+?\.(?:m3u8|mp4)(?:\?[^"'<>\\\s]*)?/i
  );

  if (direct) {
    return {
      url: direct[0],
      headers: { Referer: url }
    };
  }

  throw new Error(
    "No se encontró un vídeo compatible. " +
    "Comprueba si el reproductor externo permite la captura."
  );
}
