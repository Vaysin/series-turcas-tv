export async function home() {
  const url = BASE + "/series-subtituladas/";

  try {
    const html = await getPage(url);
    const items = extractItems(html, url, 60);

    if (!items.length) return [];

    return [
      {
        id: "series-subtituladas",
        title: "Series subtituladas",
        ref: "/series-subtituladas/",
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
    { id: "subtituladas", label: "Subtituladas" },
    { id: "audio", label: "Audio" }
  ];

  const chosen = tabs.some(t => t.id === tab)
    ? tab
    : "subtituladas";

  try {
    const category =
      chosen === "audio"
        ? {
            id: "series-audio",
            title: "Series en audio",
            ref: "/series-audio/"
          }
        : {
            id: "series-subtituladas",
            title: "Series subtituladas",
            ref: "/series-subtituladas/"
          };

    const url = new URL(category.ref, BASE).href;
    const html = await getPage(url);
    const items = extractItems(html, url, 60);

    return {
      tabs,
      tab: chosen,
      rows: items.length
        ? [
            {
              id: category.id,
              title: category.title,
              ref: category.ref,
              items
            }
          ]
        : []
    };
  } catch (error) {
    log("section error: " + String(error?.message || error));
    return { tabs, tab: chosen, rows: [] };
  }
}

export async function browse(ref, cursor) {
  let url;

  try {
    const target =
      typeof ref === "string" && ref
        ? ref
        : "/series-subtituladas/";

    url = new URL(target, BASE);

    if (!isSiteUrl(url.href)) {
      url = new URL("/series-subtituladas/", BASE);
    }
  } catch {
    url = new URL("/series-subtituladas/", BASE);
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
    const items = extractItems(html, pageUrl, 60);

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
