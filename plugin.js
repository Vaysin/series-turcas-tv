const BASE = "https://kaj.seriesturcastv.to";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// Dominio raíz (seriesturcastv.to): acepta cualquier subdominio del sitio.
const ROOT = new URL(BASE).hostname.split(".").slice(-2).join(".");

function log(message) {
  try {
    kino.log(String(message));
  } catch {
    // kino.log no disponible
  }
}

log("KINO API VERSION: " + kino.apiVersion);
log("KINO APP VERSION: " + kino.appVersion);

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
  const re = new RegExp(
    "\\b" + escapedName + "\\s*=\\s*(['\"])(.*?)\\1",
    "i"
  );

  const match = String(block).match(re);
  return match ? decodeEntities(match[2]) : "";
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
    attr(img, "data-lazy-srcset"),
    attr(img, "data-srcset"),
    attr(img, "srcset"),
    attr(img, "src")
  ];

  // También buscar imágenes definidas mediante CSS.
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

    if (!value || /^data:/i.test(value)) continue;

    const imageUrl = absoluteUrl(value, pageUrl);

    if (/^https?:\/\//i.test(imageUrl)) {
      return imageUrl;
    }
  }
  return "";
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

  const image = poster ? absoluteUrl(poster, ref) : "";
log("MAKE ITEM IMAGEN: " + JSON.stringify({
  title: cleanTitle,
  posterOriginal: poster,
  imageFinal: image
}));
  return {
    id: slugFrom(ref),
    ref,
    title: cleanTitle,
    kind,
    poster: image || undefined,
    backdrop: image || undefined,
    overview: textOnly(overview) || undefined
  };
}

// Páginas del menú/pie que no son series (se compara el slug completo).
const NON_SERIES_SLUG =
  /^(home|series|series-subtituladas|series-audio|capitulos|capitulos-subtituladas|capitulos-audio|calendario|contacto|politicas-de-privacidad|terminos-y-condiciones|login|registro|buscar|sitemap_index\.xml|feed)$/i;


function extractItems(html, pageUrl = BASE, limit = 100) {
  const found = new Map();

  const linkRe =
    /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;

  let match;
  let anchors = 0;
  let withImg = 0;

  while (
    (match = linkRe.exec(html)) !== null &&
    found.size < limit
  ) {
    anchors++;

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
    if (anchors <= 12) {
  log("DEBUG ANCLA " + anchors + ": " + JSON.stringify({
    href,
    html: inner.slice(0, 1800),
    parent: html.slice(
      Math.max(0, match.index - 1200),
      match.index
    ).slice(-1200)
  }));
}
    // Buscar posibles portadas.
    const imageTags = inner.match(
      /<(?:img|source)\b[^>]*>/gi
    ) || [];

    let poster = "";

    for (const img of imageTags) {
      poster = extractImage(img, pageUrl);
      if (poster) break;
    }

    // No descartar series sin portada.
    if (poster) withImg++;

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

log("CATALOGO ANTES MAKEITEM: " + JSON.stringify({
  title,
  poster
}));

    const item = makeItem(href, title, poster);
    
    log("ORIGEN EXTRACTITEMS: " + pageUrl);
    
    if (item && found.size < 2) {
  log("ITEM COMPLETO: " + JSON.stringify(item));
}  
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

  log("ORIGEN EXTRACTITEMS: " + pageUrl);

} 

log("HTML catálogo primeros 5000: " + html.slice(0, 5000));

log("Primeras imágenes encontradas: " +
  (html.match(/<img\b[^>]*>/gi) || []).slice(0, 5).join(" | "));

log("extractItems: anchors=" + anchors +
  " conImagen=" + withImg +
  " items=" + found.size);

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
  const url = BASE + "/home/";

  try {
    const html = await getPage(url);

    log("HOME EJECUTADO: " + url);

    const items = extractItems(html, url, 60);
    log(
  "SECTION ITEMS SALIDA: " +
  JSON.stringify(items.slice(0, 10).map(item => ({
    title: item.title,
    ref: item.ref,
    poster: item.poster
  })))
);

    log("HOME ITEMS SALIDA: " + JSON.stringify(items.slice(0, 3)));

    if (!items.length) return [];

    return [
      {
        id: "series-destacadas",
        title: "Series destacadas",
        ref: "/series/",
        items
      }
    ];
  } catch (error) {
    log("home error: " + String(error?.message || error));
    return [];
  }
}

export async function section({ tab }) {
  const tabs = [
    { id: "inicio", label: "Inicio" },
    { id: "series", label: "Series" }
  ];

  const chosen = tabs.some(t => t.id === tab)
    ? tab
    : "inicio";

  try {
    // PESTAÑA INICIO
    if (chosen === "inicio") {
      const rows = await home();

      return {
        tabs,
        tab: chosen,
        rows
      };
    }

    // PESTAÑA SERIES
    const categories = [
      {
        id: "series-subtituladas",
        title: "Series subtituladas",
        ref: "/series-subtituladas/"
      },
      {
        id: "series-audio",
        title: "Series en audio",
        ref: "/series-audio/"
      }
    ];

    const rows = [];

    for (const category of categories) {
      const url = new URL(category.ref, BASE).href;
      const html = await getPage(url);
      const items = extractItems(html, url, 60);

      log(
        "SECTION " + category.id +
        ": " + items.length + " series"
      );

      if (items.length) {
        rows.push({
          id: category.id,
          title: category.title,
          ref: category.ref,
          items
        });
      }
    }

    return {
      tabs,
      tab: chosen,
      rows
    };

  } catch (error) {
    log("section error: " + String(error?.message || error));

    return {
      tabs,
      tab: chosen,
      rows: []
    };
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

  // WordPress pagina como /series/page/2/
  if (page > 1) {
    const basePath = url.pathname
      .replace(/\/page\/\d+\/?$/, "")
      .replace(/\/+$/, "");

    pageUrl = new URL(basePath + "/page/" + page + "/", BASE).href;
  }

  try {
    const html = await getPage(pageUrl);
    
    log("BROWSE EJECUTADO: " + pageUrl);
   
    const items = extractItems(html, pageUrl, 60);

    log("BROWSE ITEMS SALIDA: " + JSON.stringify(items.slice(0, 3)));

    return {
      items,
      next: items.length >= 20 ? String(page + 1) : null
    };
  } catch (error) {
    log("browse error: " + String(error?.message || error));

    if (page > 1) {
      return { items: [], next: null };
    }

    throw error;
  }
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

  const descriptionMatch = html.match(
    /<meta\b(?=[^>]*\bname\s*=\s*["']description["'])[^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*>/i
  );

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
 
  log("POSTER DETECTADO: " + posterUrl);
 
  const series = {
  title,
  overview: descriptionMatch
    ? decodeEntities(descriptionMatch[1])
    : "",
  poster: posterUrl || undefined,
  backdrop: posterUrl || undefined
};

log("SERIE COMPLETA: " + JSON.stringify(series));

const episodeList = [];
  const seen = new Set();

const linkRe =
  /<a\b(?=[^>]*class\s*=\s*["'][^"']*\bepisod\b[^"']*["'])[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;

let match;
let currentSeason = 1;

while ((match = linkRe.exec(html)) !== null) {
  const episodeUrl = absoluteUrl(match[2], url);
  const label = textOnly(match[3]);

  const cleanLabel = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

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

  // Si no se detectan capítulos, permitir abrir la página de la serie.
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

  // 1. Página del capítulo
  let result = await tryCapture(url);
  if (result) return result;

  // 2. Iframes de los servidores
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

  // 3. URL directa en el HTML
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
