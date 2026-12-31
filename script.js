/* =========================================================
   LIST RENDERER
   Fills every <div data-list="..."> from /data/<name>.json.

     data-list   projects | articles | recent | timeline | publications | photos
                 (recent = articles and projects together, for Home)
     data-limit  optional; show only the first N items
     data-filter list pages only: show the tag bar and honour ?tag=
     data-level  heading level for each row (default 3; 4 under an h3)
     data-kinds  timeline only: space-separated kinds to include
     data-types  timeline only: space-separated types to include
     data-years  timeline only: show each period as years (2023–2024)
     data-view   timeline only: "list" for plain date | title rows,
                 "cv" for the CV layout

   Items are written once with { en, ja } fields; the page
   language comes from <html lang>. Lists are shown newest
   first in the order they appear in the JSON file.
   ========================================================= */

(function () {

    const LANG = document.documentElement.lang.startsWith("ja") ? "ja" : "en";

    const TEXT = {
        en: {
            award: "Award",
            talk: "Presentation",
            organizer: "Organizer",
            competition: "Competition",
            internship: "Internship",
            seminar: "Seminar",
            research: "Research",
            club: "Club",
            volunteer: "Volunteer",
            qualification: "Qualification",
            education: "Education",
            work: "Work",
            present: "Present",
            now: "Now",
            months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
            kinds: { all: "All", research: "Research", other: "Extracurricular", career: "Education & work" },
            kindsLabel: "Filter the timeline",
            shown: (n) => `Showing ${n} ${n === 1 ? "entry" : "entries"}`,
            written: { en: "English", ja: "Japanese" },
            published: "Published",
            updated: "Updated",
            kind: { articles: "Blog", projects: "Project" },
            tags: "Tags",
            all: "All",
            showAll: "Show all",
            matches: (tag, n) => `${n} ${n === 1 ? "item" : "items"} tagged #${tag}`,
            noMatch: (tag) => `Nothing is tagged #${tag}.`,
            empty: {
                projects: "Projects will appear here.",
                recent: "Posts and projects will appear here.",
                articles: "Articles are on the way.",
                timeline: "Coming soon.",
                publications: "Publications will appear here.",
                photos: "Photos will appear here."
            },
            failed: "Couldn't load this list. Please reload the page."
        },
        ja: {
            award: "受賞",
            talk: "発表",
            organizer: "企画・運営",
            competition: "大会",
            internship: "インターン",
            seminar: "ゼミ",
            research: "研究経験",
            club: "団体活動",
            volunteer: "ボランティア",
            qualification: "資格",
            education: "学歴",
            work: "職歴",
            present: "在学中",
            now: "現在",
            kinds: { all: "すべて", research: "研究", other: "課外活動", career: "学歴・職歴" },
            kindsLabel: "年表の絞り込み",
            shown: (n) => `${n}件を表示中`,
            written: { en: "英語", ja: "日本語" },
            published: "公開",
            updated: "更新",
            kind: { articles: "ブログ", projects: "プロジェクト" },
            tags: "タグ",
            all: "すべて",
            showAll: "すべて表示",
            matches: (tag, n) => `#${tag} の記事・プロジェクト：${n}件`,
            noMatch: (tag) => `#${tag} が付いたものはありません.`,
            empty: {
                projects: "プロジェクトはここに表示されます.",
                recent: "記事とプロジェクトはここに表示されます.",
                articles: "記事は準備中です.",
                timeline: "準備中です.",
                publications: "論文はここに表示されます.",
                photos: "写真はここに表示されます."
            },
            failed: "一覧を読み込めませんでした. ページを再読み込みしてください."
        }
    }[LANG];

    // Where a tag on a card leads: the list page, filtered by that tag.
    // The blog exists only in Japanese.
    const LIST_PAGE = {
        projects: LANG === "ja" ? "/jp/projects/" : "/projects/",
        articles: "/jp/blog/"
    };

    // Heading level and view for list rows; set per container before rendering.
    let LEVEL = 3;
    let VIEW = "";
    let YEARS = false;   // data-years: show periods as years only


    /* ---------- helpers ---------- */

    const escapeHtml = (value) =>
        String(value ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[c]));

    // Pick the current language, falling back to the other one.
    const pick = (field) => {
        if (field == null || typeof field === "string") return field ?? "";
        return field[LANG] || field.en || field.ja || "";
    };

    const isExternal = (url) => /^https?:\/\//.test(url);

    const linkAttrs = (url) =>
        isExternal(url) ? ' target="_blank" rel="noopener noreferrer"' : "";

    const tagHref = (list, tag) => `${LIST_PAGE[list]}?tag=${encodeURIComponent(tag)}`;

    // Tags are links to the filtered list page, like hashtags.
    const tagList = (tags, list) =>
        tags && tags.length
            ? `<ul class="tags" aria-label="${TEXT.tags}">${tags.map((t) => LIST_PAGE[list]
                ? `<li><a class="tag" href="${escapeHtml(tagHref(list, t))}">#${escapeHtml(t)}</a></li>`
                : `<li>${escapeHtml(t)}</li>`).join("")}</ul>`
            : "";


    /* ---------- renderers ---------- */

    // Published (and, when set, updated) dates, e.g.
    // "Published 2026-10-03 · Updated 2026-10-10" / "2026-10-03 公開 · 2026-10-10 更新".
    function dates(item) {
        const one = (label, d) => {
            const time = `<time datetime="${escapeHtml(d)}">${escapeHtml(d)}</time>`;
            return LANG === "ja" ? `${time} ${label}` : `${label} ${time}`;
        };
        return [one(TEXT.published, item.date), item.updated ? one(TEXT.updated, item.updated) : ""]
            .filter(Boolean).join(" · ");
    }

    // A post or a project: thumbnail, title, dates, caption, hashtags.
    // list is "articles" or "projects"; showKind labels it on mixed lists.
    function card(item, list, showKind = false) {
        const title = escapeHtml(pick(item.title));
        // The title is shown in the page language when there is one,
        // so its lang follows what is actually displayed.
        const titleLang = item.title && item.title[LANG] ? LANG : (item.lang || LANG);
        const written = item.lang && item.lang !== LANG ? TEXT.written[item.lang] : "";
        // A post kept on another site (e.g. Zenn) names that site and gets ↗.
        const host = isExternal(item.url) ? new URL(item.url).hostname.replace(/^www\./, "") : "";
        const site = { "zenn.dev": "zenn", "note.com": "note" }[host] || host;
        const thumb = item.thumb
            ? `<img class="card-thumb" src="${escapeHtml(item.thumb)}" alt="" loading="lazy">`
            : `<div class="card-thumb card-thumb-placeholder" aria-hidden="true"><span>${title.charAt(0)}</span></div>`;

        return `
            <article class="card">
                ${thumb}
                <div class="card-body">
                    ${showKind || written || host ? `<p class="card-meta">
                        ${showKind ? `<span class="badge">${escapeHtml(TEXT.kind[list])}</span>` : ""}
                        ${written ? `<span class="badge" lang="${escapeHtml(item.lang)}">${escapeHtml(written)}</span>` : ""}
                        ${host ? `<span class="badge" lang="en">${escapeHtml(site)}</span>` : ""}
                    </p>` : ""}
                    <h${LEVEL} class="card-title" lang="${escapeHtml(titleLang)}">
                        <a class="card-link" href="${escapeHtml(item.url)}"${linkAttrs(item.url)}>${title}${host ? " ↗" : ""}</a>
                    </h${LEVEL}>
                    <p class="card-dates">${dates(item)}</p>
                    <p class="card-summary">${escapeHtml(pick(item.summary))}</p>
                    ${tagList(item.tags, list)}
                </div>
            </article>`;
    }

    // Home: posts and projects together, most recently published or
    // updated first, under a heading per year.
    const latest = (item) => item.updated || item.date || "";

    function recent(items) {
        const sorted = items
            .map((item, i) => [item, i])
            .sort(([a, i], [b, j]) => latest(b).localeCompare(latest(a)) || i - j)
            .map(([item]) => item);

        const groups = [];
        for (const item of sorted) {
            const year = latest(item).slice(0, 4);
            if (!groups.length || groups[groups.length - 1].year !== year) groups.push({ year, items: [] });
            groups[groups.length - 1].items.push(item);
        }

        const level = LEVEL;
        return groups.map((g) => {
            LEVEL = level + 1;
            const cards = g.items.map((item) => card(item, item.list, true)).join("");
            LEVEL = level;
            return `<h${level} class="year-heading">${escapeHtml(g.year)}</h${level}>
                <div class="card-grid">${cards}</div>`;
        }).join("");
    }

    /* ---------- timeline (profile) ---------- */

    // "2025-06" → { y: "2025", m: 6 }; "2025" → { y: "2025", m: 0 }
    const parseDate = (d) => {
        const [y, m] = String(d || "").split("-");
        return { y, m: parseInt(m, 10) || 0 };
    };

    const fmtDate = ({ y, m }, withYear = true) => {
        if (!m) return y;
        if (LANG === "ja") return withYear ? `${y}年${m}月` : `${m}月`;
        return withYear ? `${TEXT.months[m - 1]} ${y}` : TEXT.months[m - 1];
    };

    // The period shown on each entry, e.g. 2025年6月–10月 / Jun–Oct 2025.
    function period(item) {
        let { start, end } = item;
        if (YEARS) {
            start = (start || "").slice(0, 4);
            end = end === "present" ? end : (end || "").slice(0, 4);
            if (start && start === end) end = "";
        }
        if (end === "present") return start ? `${fmtDate(parseDate(start))}–` : TEXT.present;
        if (!start) return end ? (LANG === "ja" ? `〜${end}` : `–${end}`) : "";
        if (!end) return fmtDate(parseDate(start));
        const s = parseDate(start), e = parseDate(end);
        if (s.y === e.y && s.m && e.m) {
            return LANG === "ja"
                ? `${s.y}年${s.m}月–${e.m}月`
                : `${TEXT.months[s.m - 1]}–${TEXT.months[e.m - 1]} ${s.y}`;
        }
        return `${fmtDate(s)}–${fmtDate(e)}`;
    }

    // Newest first by start (or end); "present" with no start goes on top.
    const sortKey = (item) =>
        !item.start && item.end === "present" ? "9999" : (item.start || item.end || "0000");

    // Related pages (reports, articles) listed under an entry, like a
    // publication's arXiv / DOI links.
    const entryLinks = (item) => (item.links || []).length
        ? `<div class="publication-links">${item.links.map((l) =>
            `<a href="${escapeHtml(l.url)}"${linkAttrs(l.url)}>${escapeHtml(pick(l.label))}${isExternal(l.url) ? "\u00a0↗" : ""}</a>`).join("")}</div>`
        : "";

    function timelineEntry(item) {
        const detail = pick(item.detail);
        const heading = entryHeading(item);

        return `
                <li class="chrono-item" data-kind="${escapeHtml(item.kind)}">
                    <p class="chrono-meta">
                        <span class="badge badge-${escapeHtml(item.type)}">${escapeHtml(TEXT[item.type] || item.type)}</span>
                        <span class="chrono-period">${escapeHtml(period(item))}</span>
                    </p>
                    <h${LEVEL}>${heading}</h${LEVEL}>
                    ${detail ? `<p>${escapeHtml(detail)}</p>` : ""}
                    ${entryLinks(item)}
                </li>`;
    }

    const newestFirst = (items) => items
        .map((item, i) => [item, i])
        .sort(([a, i], [b, j]) => sortKey(b).localeCompare(sortKey(a)) || i - j)
        .map(([item]) => item);

    const entryHeading = (item) => {
        const title = escapeHtml(pick(item.title));
        return item.url
            ? `<a href="${escapeHtml(item.url)}"${linkAttrs(item.url)}>${title}${isExternal(item.url) ? "\u00a0↗" : ""}</a>`
            : title;
    };

    // CV view: period | title and detail, newest first, no grouping.
    function cvList(items) {
        return `<ol class="cv-list">${newestFirst(items).map((item) => {
            const detail = pick(item.detail);
            return `
                <li class="cv-row">
                    <span class="cv-period">${escapeHtml(period(item))}</span>
                    <div class="cv-body">
                        <h${LEVEL}>${entryHeading(item)}</h${LEVEL}>
                        ${detail ? `<p>${escapeHtml(detail)}</p>` : ""}
                        ${entryLinks(item)}
                    </div>
                </li>`;
        }).join("")}</ol>`;
    }

    // Items grouped by year, with buttons that show one kind at a time.
    function timeline(items, container) {
        if (VIEW === "cv" || VIEW === "list") return cvList(items);
        const sorted = newestFirst(items);

        const groups = [];
        for (const item of sorted) {
            const key = sortKey(item).slice(0, 4);
            const label = key === "9999" ? TEXT.now : key;
            if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
            groups[groups.length - 1].items.push(item);
        }

        const kinds = ["all", ...new Set(items.map((item) => item.kind))];
        const buttons = kinds.map((k) =>
            `<button type="button" class="tag chrono-btn" data-kind="${k}" aria-pressed="${k === "all"}">${escapeHtml(TEXT.kinds[k] || k)}</button>`
        ).join("");

        return `
            <div class="chrono-filter" role="group" aria-label="${escapeHtml(TEXT.kindsLabel)}">${buttons}</div>
            <p class="chrono-status" role="status">${escapeHtml(TEXT.shown(items.length))}</p>
            <ol class="chrono">${groups.map((g) => `
                <li class="chrono-year">
                    <span class="chrono-label">${escapeHtml(g.label)}</span>
                    <ol class="chrono-items">${g.items.map(timelineEntry).join("")}</ol>
                </li>`).join("")}
            </ol>`;
    }

    function wireTimeline(container) {
        if (container.dataset.view === "cv" || container.dataset.view === "list") return;
        const buttons = container.querySelectorAll(".chrono-btn");
        const status = container.querySelector(".chrono-status");

        buttons.forEach((button) => button.addEventListener("click", () => {
            const kind = button.dataset.kind;
            buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));

            let shown = 0;
            container.querySelectorAll(".chrono-item").forEach((item) => {
                item.hidden = kind !== "all" && item.dataset.kind !== kind;
                if (!item.hidden) shown++;
            });
            container.querySelectorAll(".chrono-year").forEach((year) => {
                year.hidden = !year.querySelector(".chrono-item:not([hidden])");
            });
            status.textContent = TEXT.shown(shown);
        }));
    }

    // Titles and journals are kept in English on both language pages.
    function publicationRow(item) {
        const links = (item.links || [])
            .map((l) => `<a href="${escapeHtml(l.url)}"${linkAttrs(l.url)}>${escapeHtml(l.label)} ↗</a>`)
            .join("");

        return `
            <li class="publication">
                <span class="publication-year">${escapeHtml(item.year)}</span>
                <div class="publication-body">
                    <h${LEVEL} lang="en">${escapeHtml(item.title)}</h${LEVEL}>
                    <p class="journal" lang="en"><em>${escapeHtml(item.journal)}</em></p>
                    ${links ? `<div class="publication-links">${links}</div>` : ""}
                </div>
            </li>`;
    }

    function photoCard(item) {
        return `
            <a class="photo-card" href="${escapeHtml(item.page)}" target="_blank" rel="noopener noreferrer">
                <img src="${escapeHtml(item.src)}" alt="${escapeHtml(pick(item.alt))}" loading="lazy">
            </a>`;
    }

    const RENDERERS = {
        projects: { item: (item) => card(item, "projects"), wrap: (html) => `<div class="card-grid">${html}</div>` },
        articles: { item: (item) => card(item, "articles"), wrap: (html) => `<div class="card-grid">${html}</div>` },
        recent: { all: recent },
        timeline: { all: timeline, after: wireTimeline },
        publications: { item: publicationRow, wrap: (html) => `<ol class="publication-list">${html}</ol>` },
        photos: { item: photoCard, wrap: (html) => html }
    };


    /* ---------- tag filter (list pages) ---------- */

    // The bar lists every tag with its count; each chip is a plain link
    // to ?tag=…, so a filtered view can be shared and Back works.
    function filterBar(name, all, active) {
        const counts = new Map();
        for (const item of all) for (const t of item.tags || []) counts.set(t, (counts.get(t) || 0) + 1);

        const chip = (href, label, current) =>
            `<li><a class="tag" href="${escapeHtml(href)}"${current ? ' aria-current="true"' : ""}>${label}</a></li>`;

        const chips = [chip(LIST_PAGE[name], escapeHtml(TEXT.all), !active)]
            .concat([...counts].map(([t, n]) =>
                chip(tagHref(name, t), `#${escapeHtml(t)} <span class="tag-count">${n}</span>`, t === active)));

        return `<nav class="tag-filter" aria-label="${TEXT.tags}"><ul class="tags">${chips.join("")}</ul></nav>`;
    }

    function filterStatus(name, active, n) {
        if (!active) return "";
        const text = n ? TEXT.matches(active, n) : TEXT.noMatch(active);
        return `<p class="filter-status" role="status">${escapeHtml(text)}
            <a class="text-link" href="${escapeHtml(LIST_PAGE[name])}">${escapeHtml(TEXT.showAll)}</a></p>`;
    }


    /* ---------- main ---------- */

    const cache = {};

    const load = (name) =>
        cache[name] ??= name === "recent"
            // Home's mixed list: every post and project, each marked with its list.
            ? Promise.all(["articles", "projects"].map((list) =>
                load(list).then((items) => items.map((item) => ({ ...item, list })))))
                .then((lists) => lists.flat())
            : fetch(`/data/${name}.json`).then((response) => {
                if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
                return response.json();
            });

    document.querySelectorAll("[data-list]").forEach(async (container) => {
        const name = container.dataset.list;
        const renderer = RENDERERS[name];
        if (!renderer) return;

        const limit = parseInt(container.dataset.limit, 10);
        const filtering = "filter" in container.dataset && LIST_PAGE[name];
        const active = filtering ? new URLSearchParams(location.search).get("tag") : null;

        try {
            let items = await load(name);

            // data-kinds / data-types keep only the listed values.
            for (const field of ["kinds", "types"]) {
                const keep = container.dataset[field]?.split(/\s+/);
                const key = field === "kinds" ? "kind" : "type";
                if (keep) items = items.filter((item) => keep.includes(item[key]));
            }

            // The newest entries first, so data-limit keeps the latest ones.
            if (name === "timeline") items = newestFirst(items);
            if (name === "recent") items = [...items].sort((a, b) => latest(b).localeCompare(latest(a)));

            const all = items;
            if (active) items = items.filter((item) => (item.tags || []).includes(active));
            if (limit > 0) items = items.slice(0, limit);

            LEVEL = parseInt(container.dataset.level, 10) || 3;
            VIEW = container.dataset.view || "";
            YEARS = "years" in container.dataset;
            const list = !items.length ? null
                : renderer.all ? renderer.all(items, container)
                : renderer.wrap(items.map(renderer.item).join(""));
            const body = list ?? (active ? "" : `<p class="list-empty">${escapeHtml(TEXT.empty[name])}</p>`);

            container.innerHTML = filtering
                ? filterBar(name, all, active) + filterStatus(name, active, items.length) + body
                : body;
            if (renderer.after && list) renderer.after(container);
        } catch (error) {
            console.error(error);
            container.innerHTML = `<p class="list-empty">${escapeHtml(TEXT.failed)}</p>`;
        }

        container.removeAttribute("aria-busy");
    });


    /* ---------- CV: build date (PDF only) ---------- */

    // tools/build-cv.sh opens the CV with ?updated=YYYY-MM-DD so the PDF
    // carries its date; the web version shows none.
    const updated = new URLSearchParams(location.search).get("updated");
    const stamp = document.querySelector(".cv-updated");
    if (stamp && /^\d{4}-\d{2}-\d{2}$/.test(updated || "")) {
        const time = stamp.querySelector("time");
        time.dateTime = updated;
        time.textContent = updated;
        stamp.hidden = false;
    }

})();
