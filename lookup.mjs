// The same release reader runs in a browser or behind Harvest's public GET routes.
// Only fixed dataset paths and validated IDs reach the origin. No user credentials are sent.
export const base = "https://altared-llc.github.io/harvest-data/v1/";
const release = "2026.12.26-1";
const prefix = "/api/public/v1/";
const lower = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase();
const bucket = (s, n) => Array.from(s).reduce((h, a) => (h * 31 + a.codePointAt(0)) % n, 0);
class QueryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function assert(ok, message = "Invalid query parameter") {
  if (!ok) throw new QueryError(400, message);
}
const missing = () => {
  throw new QueryError(404, "No matching record in this release");
};
const has = (o, k) => Object.hasOwn(o, k);
const compact = ([id, name, authors, family, rank, status, accepted_id, climate, lifeform]) => ({
  id,
  name,
  authors,
  family,
  rank,
  status,
  accepted_id,
  climate,
  lifeform,
});
export async function lookup(url, root = base) {
  const path = url.pathname.slice(prefix.length).replace(/\/$/, "");
  const [kind, id, sub, ...extra] = path.split("/");
  if (extra.length || path.includes("//")) missing();
  const p = Object.fromEntries(url.searchParams);
  assert(
    url.search.length < 1200 && Object.keys(p).length === [...url.searchParams].length,
    "Duplicate or oversized query",
  );
  const opt = (name, pattern) => {
    const v = has(p, name) ? p[name].trim() : "";
    delete p[name];
    assert(v.length <= 100 && (!v || !pattern || pattern.test(v)), "Invalid " + name);
    return v;
  };
  const number = (name, fallback, min, max) => {
    const n = Number(opt(name, /^\d{1,10}$/) || fallback);
    assert(n >= min && n <= max, "Invalid " + name);
    return n;
  };
  const limit = number("limit", 25, 1, 100),
    offset = number("offset", 0, 0, 2000000);
  const end = () => assert(!Object.keys(p).length, "Unknown filter or unsupported combination");
  const list = (rows, from = offset, more = false) => ({
    items: rows.slice(from, from + limit),
    next_offset: more || rows.length > from + limit ? offset + limit : null,
  });
  const cache = new Map();
  async function read(file) {
    if (cache.has(file)) return cache.get(file);
    const r = await fetch(root + file, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404) missing();
    if (!r.ok || !r.body) throw Error("Unavailable");
    const data = file.endsWith(".bin")
      ? await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json()
      : await r.json();
    cache.set(file, data);
    return data;
  }
  const meta = (k) => read(k + ".json");
  const bin = (k) => read(k + ".bin");
  async function byKey(type, key, n) {
    const data = await bin(type + "/" + bucket(key, n));
    return has(data, key) ? data[key] : missing();
  }
  async function nameById(key) {
    assert(/^[1-9]\d{0,6}$/.test(key));
    const data = await bin("name/" + Math.floor(Number(key) / 2500));
    return has(data, key) ? data[key] : missing();
  }
  async function names(genus = "", omit = 0) {
    const q = lower(genus || opt("q")),
      rank = lower(genus ? "Species" : opt("rank")),
      status = lower(genus ? "Accepted" : opt("status"));
    const area = opt("area", /^[a-zA-Z0-9]{3}$/).toUpperCase(),
      origin = opt("origin", /^(native|introduced)$/);
    end();
    assert(!origin || area, "Origin requires an area");
    const match = (r) =>
      r[0] !== omit &&
      lower(r[1]).startsWith(q) &&
      (!rank || lower(r[4]) === rank) &&
      (!status || lower(r[5]) === status) &&
      (!genus || lower(r[9]) === q);
    if (area) {
      if (!(await meta("areas")).some((a) => a.area_code === area)) missing();
      return list(
        (await bin("area/" + area))
          .filter(
            (r) =>
              match(r) &&
              (!origin || (!r[11] && !r[12] && r[10] === Number(origin === "introduced"))),
          )
          .map(compact),
      );
    }
    const browse = !q && rank === "species" && status === "accepted";
    assert(q || browse, "Provide q, area or both status=Accepted and rank=Species");
    const idx = await meta("index");
    let skip = offset,
      scanned = 0;
    const found = [];
    for (let i = 0; i < idx.length; i++) {
      const [first, last, count] = idx[i];
      if (first > q + "\uffff") break;
      if (last < q) continue;
      if (browse && skip >= count) {
        skip -= count;
        continue;
      }
      if (++scanned > 12) throw new QueryError(400, "Narrow the name prefix for this filter");
      const rows = await bin("search/" + i);
      for (const r of rows)
        if (match(r)) {
          if (skip) {
            skip--;
            continue;
          }
          found.push(compact(r));
          if (found.length > limit) return list(found, 0);
        }
    }
    return list(found, 0);
  }
  if (kind === "field" || kind === "climate" || kind === "checklist") {
    const plant = async (sym) => {
      assert(/^(us-)?[A-Z0-9-]{1,20}$/.test(sym), "Expected a field symbol");
      const group = await bin("field/profile-" + bucket(sym, 128));
      return has(group, sym) ? group[sym] : missing();
    };
    if (sub) missing();
    if (kind === "field") {
      end();
      return id ? plant(id) : meta("field/summary");
    }
    if (kind === "checklist") {
      if (id) missing();
      const q = lower(opt("q")),
        family = lower(opt("family")),
        regional = opt("regional", /^true$/),
        photo = opt("photo", /^true$/),
        flower = opt("flower", /^true$/);
      end();
      const rows = (await bin("field/catalog")).filter(
        ([symbol, name, common, f, r, p, b]) =>
          (!family || lower(f) === family) &&
          (!regional || r) &&
          (!photo || p) &&
          (!flower || b) &&
          (!q || lower(name).startsWith(q) || lower(common).startsWith(q) || lower(symbol) === q),
      );
      return {
        total: rows.length,
        ...list(
          rows
            .slice(offset, offset + limit + 1)
            .map(([symbol, name, common, family, regional, photo, flower, lifeform]) => ({
              symbol,
              name,
              common,
              family,
              regional,
              photo,
              flower,
              lifeform,
            })),
          0,
        ),
      };
    }
    assert(/^\d{5}$/.test(id), "Provide a five-digit county FIPS");
    const sym = opt("symbol"),
      scenario = opt("scenario", /^ssp(126|245|370|585)$/),
      period = opt("period", /^(2020-2039|2040-2059|2060-2079|2080-2099)$/);
    end();
    const group = await bin("field/climate-" + id.slice(0, 2));
    if (!has(group, id)) missing();
    const d = group[id],
      p = sym ? await plant(sym) : null;
    const rows = [];
    for (const [sc, years] of Object.entries(d.projections)) {
      if (scenario && sc !== scenario) continue;
      for (const [year, values] of Object.entries(years)) {
        if (period && year !== period) continue;
        const change = {},
          outside = [];
        for (const [k, v] of Object.entries(values)) {
          change[k] = v == null || d.baseline[k] == null ? null : +(v - d.baseline[k]).toFixed(2);
          if (v != null && p?.range?.[k]) {
            const [low, , high] = p.range[k];
            if (v < low || v > high)
              outside.push({ indicator: k, side: v < low ? "below" : "above" });
          }
        }
        rows.push({
          scenario: sc,
          period: year,
          values,
          change,
          outside: p?.range ? outside : null,
        });
      }
    }
    return {
      ...d,
      baseline_period: "1995-2014",
      projections: rows,
      symbol: sym || null,
      historical_counties: p?.sample_count ?? null,
      p10_median_p90: p?.range ?? null,
      method:
        "World Bank CCKP CMIP6 ensemble medians at the nearest quarter-degree grid point to the county centroid. Outside compares projected values to historical P10–P90 across recorded counties (at least 10). Descriptive only. No survival probability.",
      license: "https://creativecommons.org/licenses/by-sa/4.0/",
    };
  }
  if (!kind)
    return {
      title: "Harvest Data",
      guide: "https://altared-llc.github.io/harvest-data/api.html",
      release,
      collections: [
        "names",
        "common",
        "areas",
        "regional",
        "counties",
        "zip",
        "foods",
        "nutrients",
        "harvest",
        "sources",
        "stats",
        "checklist",
        "field",
        "climate",
      ],
    };
  if (!id) {
    if (["sources", "stats", "areas"].includes(kind)) {
      end();
      return meta(kind);
    }
    if (kind === "names") return names();
    if (kind === "harvest") {
      end();
      return list(await meta("harvest"));
    }
    const q = lower(opt("q"));
    if (kind === "common") {
      end();
      assert(q, "Provide a name prefix");
      return list((await bin("common")).filter((r) => lower(r.common_name).startsWith(q)));
    }
    if (kind === "nutrients") {
      end();
      return list((await meta("nutrients")).filter((r) => lower(r.name).includes(q)));
    }
    if (kind === "foods") {
      const source = opt("source", /^(foundation|sr)$/),
        nut = opt("nutrient", /^\d{1,5}$/);
      end();
      const foods = (await bin("foods")).filter(
        (r) => (!source || r.source === source) && lower(r.description).includes(q),
      );
      if (!nut) return list(foods);
      if (!(await meta("nutrients")).some((n) => String(n.id) === nut)) missing();
      const byId = new Map(foods.map((f) => [f.fdc_id, f]));
      return list(
        (await bin("nutrient/" + nut))
          .filter((r) => byId.has(r[0]))
          .map(([i, amount, name, unit]) => ({
            ...byId.get(i),
            amount,
            name,
            unit,
          })),
      );
    }
    const state = opt("state", /^[a-zA-Z]{2}$/).toUpperCase();
    if (kind === "counties") {
      end();
      return list(
        (await meta("counties")).filter(
          (r) => (!state || r.state_code === state) && lower(r.county_name).startsWith(q),
        ),
      );
    }
    if (kind === "regional") {
      const county = opt("county", /^\d{5}$/),
        nat = opt("nativity", /^(Native|Introduced|Both)$/);
      const month = has(p, "month") ? number("month", 0, 1, 12) : 0,
        photo = opt("photo", /^true$/);
      const habit = lower(opt("habit")),
        listing = opt("listing", /^(Invasive|Noxious|Legal)$/),
        locality = lower(opt("locality"));
      const color = lower(opt("color")),
        shade = lower(opt("shade")),
        bloom = lower(opt("bloom")),
        drought = lower(opt("drought"));
      const ph = opt("ph", /^\d{1,2}(\.\d+)?$/),
        minF = opt("min_f", /^-?\d{1,3}$/);
      end();
      assert(
        !(state && county) &&
          (!nat || state || county) &&
          (!locality || listing) &&
          Number(ph) <= 14,
      );
      const evidence = month || photo ? await bin("field/flags") : null;
      let location = null;
      if (state) {
        if (!(await meta("states")).includes(state)) return list([]);
        location = new Map(
          (await bin("state/" + state))
            .filter((a) => !nat || a[{ Native: 2, Introduced: 3, Both: 4 }[nat]] > 0)
            .map(([key, county_count, native_counties, introduced_counties, both_counties]) => [
              key,
              {
                county_count,
                native_counties,
                introduced_counties,
                both_counties,
              },
            ]),
        );
      }
      if (county) {
        if (!(await meta("counties")).some((r) => r.county_fips === county)) missing();
        if (county.startsWith("09")) return list([]);
        const hits = (await bin("fips/" + county.slice(0, 2)))[county] || [];
        location = new Map(
          hits
            .map((i) => [Math.floor(i / 3), { nativity: ["Native", "Introduced", "Both"][i % 3] }])
            .filter((a) => !nat || a[1].nativity === nat),
        );
      }
      let skip = offset;
      const result = [];
      for (const [key, usda_symbol, name, common_name, rank, habits, a, flags] of await bin(
        "regional",
      )) {
        if (location && !location.has(key)) continue;
        const f = evidence?.[usda_symbol];
        if (photo && !f?.[0]) continue;
        if (
          month &&
          !(state ? [f?.[1]?.[state]] : Object.values(f?.[1] || {})).some(
            (m) => m & (1 << (month - 1)),
          )
        )
          continue;
        if (q && !lower(name).startsWith(q) && !lower(common_name).startsWith(q)) continue;
        if (habit && !habits.some((h) => lower(h) === habit)) continue;
        if (
          listing &&
          !flags?.some(([s, l]) => s === listing && (!locality || lower(l) === locality))
        )
          continue;
        if (
          (color && lower(a?.flower_color) !== color) ||
          (shade && lower(a?.shade_tolerance) !== shade) ||
          (bloom && lower(a?.bloom_period) !== bloom) ||
          (drought && lower(a?.drought_tolerance) !== drought)
        )
          continue;
        if (ph && (a?.ph_min == null || a.ph_max == null || a.ph_min > +ph || a.ph_max < +ph))
          continue;
        if (minF && (a?.temperature_min_f == null || a.temperature_min_f > +minF)) continue;
        if (skip) {
          skip--;
          continue;
        }
        result.push({
          usda_symbol,
          name,
          common_name,
          rank,
          habits,
          ...location?.get(key),
          ...(f
            ? {
                photo_count: f[0],
                flowering_filter: month ? { month, scope: state || "US and Puerto Rico" } : null,
              }
            : {}),
          bloom_period: a?.bloom_period ?? null,
          flower_color: a?.flower_color ?? null,
          drought_tolerance: a?.drought_tolerance ?? null,
          temperature_min_f: a?.temperature_min_f ?? null,
        });
        if (result.length > limit) break;
      }
      return list(result, 0);
    }
    missing();
  }
  if (kind === "harvest" && sub) {
    end();
    return (await meta("harvest")).find((r) => r.section === id && r.slug === sub) || missing();
  }
  if (kind === "names") {
    end();
    const n = await nameById(id);
    if (sub === "areas") {
      const lookup = new Map((await meta("areas")).map((a) => [a.area_code, a.area]));
      return list(
        (n.areas || [])
          .map(([area_code, introduced, extinct, doubtful]) => ({
            area_code,
            area: lookup.get(area_code) || "Unspecified",
            introduced,
            extinct,
            doubtful,
          }))
          .sort((a, b) => a.area.localeCompare(b.area)),
      );
    }
    if (sub === "synonyms")
      return list(
        (n.synonyms || []).map(([id, name, authors]) => ({
          id,
          name,
          authors,
          status: "Synonym",
        })),
      );
    if (sub === "related") return n.genus ? names(n.genus, n.id) : list([]);
    if (sub) missing();
    let target = null;
    if (n.accepted_id) {
      try {
        const t = await nameById(String(n.accepted_id));
        target = {
          id: t.id,
          name: t.name,
          authors: t.authors,
          status: t.status,
        };
      } catch (e) {
        if (e.status !== 404) throw e;
      }
    }
    return {
      ...n,
      areas: undefined,
      synonyms: undefined,
      harvest: n.harvest || [],
      usda: n.usda || [],
      target,
    };
  }
  if (kind === "regional") {
    const sym = id.toUpperCase();
    assert(/^[A-Z0-9-]{1,20}$/.test(sym));
    const r = await byKey("profile", sym, 512);
    if (sub === "counties") {
      const state = opt("state", /^[a-zA-Z]{2}$/).toUpperCase();
      end();
      const byFips = new Map((await meta("counties")).map((c) => [c.county_fips, c]));
      return list(
        r.counties
          .map(([c, nativity]) => ({ ...byFips.get(c), nativity }))
          .filter((c) => !state || c.state_code === state),
      );
    }
    end();
    if (sub) missing();
    return { ...r, counties: undefined, county_count: r.counties.length };
  }
  if (sub) missing();
  if (kind === "foods") {
    assert(/^\d{1,9}$/.test(id));
    const grams = number("grams", 100, 1, 10000);
    end();
    const f = await byKey("food", id, 256);
    return {
      ...f,
      grams,
      nutrients: f.nutrients.map((n) => ({
        ...n,
        amount_for_grams:
          n.amount != null && /^(g|mg|ug|µg|kcal|kj|iu)$/i.test(n.unit)
            ? Number(((n.amount * grams) / 100).toFixed(8))
            : null,
      })),
    };
  }
  end();
  if (kind === "usda") {
    assert(/^[\w:-]{1,90}$/.test(id));
    return byKey("usda", id.includes(":") ? id : id.toUpperCase(), 128);
  }
  if (kind === "zip" || kind === "counties") {
    assert(/^\d{5}$/.test(id));
    return kind === "zip" ? byKey("zip", id, 64) : byKey("county", id, 32);
  }
  missing();
}
export async function respond(request, root = base) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET")
    return Response.json(
      { error: "Read only" },
      { status: 405, headers: { ...headers, Allow: "GET, OPTIONS" } },
    );
  try {
    const data = await lookup(new URL(request.url), root);
    return Response.json(
      { release, sources: prefix + "sources", data },
      {
        headers: {
          ...headers,
          "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=3600",
        },
      },
    );
  } catch (e) {
    const known = e instanceof QueryError;
    return Response.json(
      { error: known ? e.message : "Archive temporarily unavailable" },
      { status: known ? e.status : 503, headers },
    );
  }
}
