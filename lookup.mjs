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
    const data = file.endsWith(".grid")
      ? await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
      : file.endsWith(".bin")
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
  const photoRow = ([id, url, license, credit, observation_id]) => ({
    id,
    url,
    license,
    credit,
    observation_id,
    source: "https://www.inaturalist.org/photos/" + id,
  });
  if (kind === "photos") {
    if (sub || !id) missing();
    assert(/^(us-)?[A-Z0-9-]{1,20}$/.test(id), "Expected a field symbol");
    const license = opt("license", /^(cc0|cc-by|cc-by-sa)$/);
    end();
    const group = await bin("season/gallery-" + bucket(id, 512));
    if (!has(group, id)) {
      const flags = await bin("season/flags");
      if (!has(flags, id)) missing();
    }
    const rows = (group[id] || []).filter((r) => !license || r[2] === license);
    const page = list(rows);
    return {
      symbol: id,
      total: rows.length,
      items: page.items.map(photoRow),
      next_offset: page.next_offset,
    };
  }
  if (kind === "outlook") {
    if (sub) missing();
    assert(/^\d{5}$/.test(id), "Provide a five-digit county FIPS");
    const version = opt("model", /^(annual|seasonal)$/) === "annual" ? "atlas" : "season";
    const scenario = opt("scenario", /^ssp(126|245|370|585)$/) || "ssp245",
      period = opt("period", /^(2020-2039|2040-2059|2060-2079|2080-2099)$/) || "2040-2059",
      change = opt("change", /^(similar|outside|gain|loss)$/),
      nativity = opt("nativity", /^(Native|Introduced|Both)$/),
      habit = lower(opt("habit")),
      q = lower(opt("q"));
    end();
    const bit =
      1 +
      4 * ["ssp126", "ssp245", "ssp370", "ssp585"].indexOf(scenario) +
      ["2020-2039", "2040-2059", "2060-2079", "2080-2099"].indexOf(period);
    const [regions, plants] = await Promise.all([
      bin(version + "/outlook-" + id.slice(0, 2)),
      bin(version + "/outlook-plants"),
    ]);
    if (!has(regions, id)) missing();
    const rows = [],
      counts = { similar: 0, outside: 0, gain: 0, loss: 0 };
    for (const packed of regions[id]) {
      const k = Math.floor(packed / 131072),
        status = ["Native", "Introduced", "Both"][k % 3];
      const [symbol, name, common, rank, habits, spatial_auc] = plants[Math.floor(k / 3)];
      if (
        (nativity && nativity !== status) ||
        (habit && !habits.some((h) => lower(h) === habit)) ||
        (q && !lower(name).startsWith(q) && !lower(common).startsWith(q) && lower(symbol) !== q)
      )
        continue;
      const baseline_similar = !!(packed & 1),
        future_similar = !!(packed & (1 << bit)),
        trend = baseline_similar
          ? future_similar
            ? "similar"
            : "loss"
          : future_similar
            ? "gain"
            : "outside";
      counts[trend]++;
      if (change && change !== trend) continue;
      rows.push({
        symbol,
        name,
        common,
        rank,
        habits,
        nativity: status,
        spatial_auc,
        baseline_similar,
        future_similar,
        change: trend,
      });
    }
    return {
      county_fips: id,
      scenario,
      period,
      model: version === "atlas" ? "annual" : "seasonal",
      counts,
      total: rows.length,
      ...list(rows),
      method:
        "Only locally recorded taxa with a climate screen. Gain and loss describe crossing the historical similarity threshold. Neither forecasts survival or local abundance.",
    };
  }
  if (kind === "us") {
    if (id || sub) missing();
    const q = lower(opt("q")),
      family = lower(opt("family")),
      phylum = lower(opt("phylum")),
      min = number("min_records", 1, 1, 999999999);
    end();
    const matches = (await bin("atlas/us")).filter(
      ([key, name, , f, h, n]) =>
        n >= min &&
        (!q || lower(name).startsWith(q) || String(key) === q) &&
        (!family || lower(f) === family) &&
        (!phylum || lower(h) === phylum),
    );
    const page = list(matches);
    return {
      total: matches.length,
      next_offset: page.next_offset,
      items: page.items.map(
        ([gbif_key, name, authored_name, family, phylum, records, field_symbol]) => ({
          gbif_key,
          name,
          authored_name,
          family,
          phylum,
          records,
          field_symbol,
          source: "https://www.gbif.org/species/" + gbif_key,
          occurrences:
            "https://www.gbif.org/occurrence/search?country=US&taxon_key=" +
            gbif_key +
            "&has_coordinate=true&has_geospatial_issue=false&occurrence_status=PRESENT&basis_of_record=HUMAN_OBSERVATION&basis_of_record=PRESERVED_SPECIMEN",
        }),
      ),
    };
  }
  if (kind === "local" && !id) {
    const lat = Number(opt("lat", /^-?\d{1,2}(?:\.\d+)?$/) || NaN),
      lon = Number(opt("lon", /^-?\d{1,3}(?:\.\d+)?$/) || NaN);
    const symbol = opt("symbol", /^(us-)?[A-Z0-9-]{1,20}$/);
    end();
    assert(
      Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180,
      "Expected decimal lat and lon",
    );
    const y = Math.round(lat * 120 - 2888),
      x = Math.round(lon * 120 + 15002);
    if (y < 0 || x < 0 || y >= 3105 || x >= 7025) missing();
    const key = "tile-" + Math.floor(y / 360) + "-" + Math.floor(x / 360) + ".grid";
    const [grid, scale, data, model, profile] = await Promise.all([
      meta("fine/grid"),
      bin("fine/scale"),
      read("fine/" + key),
      symbol ? bin("fine/model-" + bucket(symbol, 128)).then((a) => a[symbol]) : null,
      symbol
        ? bin("field/profile-" + bucket(symbol, 128)).then((a) => a[symbol] || missing())
        : null,
    ]);
    const view = new DataView(data);
    if (view.byteLength !== 3888000) throw Error("Incomplete tile");
    function at(i) {
      const start = (i * 360 + (y % 360)) * 720;
      let sum = 0;
      for (let j = 0; j <= x % 360; j++) sum += view.getInt16(start + 2 * j, true);
      return (sum << 16) >> 16;
    }
    const baseValues = [at(0), at(1), at(2)];
    if (baseValues.includes(-32768)) missing();
    const periods = grid.periods.map(([scenario, period], i) => {
      const values = baseValues.map((v, j) => (v + (i ? at(3 * i + j) : 0)) / (j === 2 ? 1 : 10));
      let analog = null;
      if (model) {
        const z = values.map(
          (v, j) =>
            ((j === 2 ? Math.log1p(v) : v) - scale.mean[j]) / scale.scale[j] - model.center[j],
        );
        let d = 0,
          k = 0;
        for (let j = 0; j < 3; j++)
          for (let h = j; h < 3; h++) d += z[j] * z[h] * model.upper[k++] * (j === h ? 1 : 2);
        analog = { squared_distance: +d.toFixed(4), similar: d <= model.cutoff };
      }
      return {
        scenario,
        period,
        ...Object.fromEntries(scale.cols.map((col, j) => [col, values[j]])),
        change: i
          ? Object.fromEntries(
              scale.cols.map((col, j) => [col, at(3 * i + j) / (j === 2 ? 1 : 10)]),
            )
          : null,
        analog,
      };
    });
    return {
      source: grid.dataset,
      reference: grid.reference,
      model: grid.model,
      grid: {
        lat: (y + 2888) / 120,
        lon: (x - 15002) / 120,
        arcseconds: 30,
        row: y,
        column: x,
        tile: key,
        sha256: grid.sha256[key],
      },
      symbol: symbol || null,
      name: profile?.name || null,
      screen: model
        ? { training_cells: model.n, spatial_auc: model.auc, cutoff: model.cutoff }
        : null,
      periods,
      method:
        "Nearest NASA grid center. Twenty-year means of daily highs, daily lows and annual precipitation. Similarity uses recorded county centroids, not local occurrences. One model, no survival probability.",
    };
  }
  if (kind === "benchmark" && !id) {
    end();
    return meta("fine/benchmark");
  }
  if (kind === "field" || kind === "climate" || kind === "checklist") {
    const plant = async (sym) => {
      assert(/^(us-)?[A-Z0-9-]{1,20}$/.test(sym), "Expected a field symbol");
      const k = bucket(sym, 128);
      const [group, addition] = await Promise.all([
        bin("field/profile-" + k),
        bin("atlas/detail-" + k),
      ]);
      if (!has(group, sym) || !has(addition, sym)) missing();
      if (kind === "climate") return { ...group[sym], analog_model: addition[sym].analog_model };
      const more = (await bin("season/detail-" + k))[sym];
      const { samples, other_links, extra_mask, ...additional } = more;
      const { analog_model, photo_links, ...extra } = addition[sym];
      return {
        ...group[sym],
        ...extra,
        ...additional,
        supplement: (await meta("fine/ohio"))[sym] || null,
        local_screen: !!(await bin("fine/model-" + k))[sym],
        photos: samples.map(photoRow),
        climate_screen: more.seasonal_screen,
        annual_screen: !!analog_model,
        photo_links: other_links.map(([photo_id, observation_id]) => ({
          photo_id,
          observation_id,
          source: "https://www.inaturalist.org/photos/" + photo_id,
          observation: "https://www.inaturalist.org/observations/" + observation_id,
        })),
      };
    };
    if (sub) missing();
    if (kind === "field") {
      end();
      return id ? plant(id) : meta("fine/summary");
    }
    if (kind === "checklist") {
      if (id) missing();
      const q = lower(opt("q")),
        family = lower(opt("family")),
        regional = opt("regional", /^true$/),
        photo = opt("photo", /^true$/),
        flower = opt("flower", /^true$/);
      end();
      const [catalog, flags] = await Promise.all([bin("field/catalog"), bin("season/flags")]);
      const rows = catalog
        .map(([s, n, c, f, r, , b, l]) => [
          s,
          n,
          c,
          f,
          r,
          !!flags[s]?.[0],
          b || !!Object.keys(flags[s]?.[1] || {}).length || !!flags[s]?.[7],
          l,
        ])
        .filter(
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
    const annual = opt("model", /^(annual|seasonal)$/) === "annual";
    const sym = opt("symbol"),
      scenario = opt("scenario", /^ssp(126|245|370|585)$/),
      period = opt("period", /^(2020-2039|2040-2059|2060-2079|2080-2099)$/);
    end();
    const group = await bin("field/climate-" + id.slice(0, 2));
    if (!has(group, id)) missing();
    const d = group[id],
      p = sym ? await plant(sym) : null;
    const model = annual
      ? p?.analog_model
      : sym
        ? (await bin("season/model-" + bucket(sym, 128)))[sym]
        : null;
    const [scale, points] = await Promise.all([
      bin(annual ? "atlas/scale" : "season/scale"),
      annual ? null : bin("season/county-" + id.slice(0, 2)),
    ]);
    const extended = (index) =>
      annual
        ? {}
        : Object.fromEntries(scale.cols.slice(6).map((k, i) => [k, points[id][index][i]]));
    function analog(values) {
      if (!model) return null;
      const v = (
        scale.cols || [
          "mean_c",
          "precip_mm",
          "frost_days",
          "hot35_days",
          "growing_days",
          "coldest_c",
        ]
      ).map((k) => values[k]);
      if (!v.every(Number.isFinite) || v[1] <= 0) return null;
      if (annual) v[1] = Math.log(v[1]);
      else for (const i of scale.logs) v[i] = Math.log1p(v[i]);
      const z = v.map(
        (x, i) => (x - (scale.mean || scale.base)[i]) / scale.scale[i] - model.center[i],
      );
      let distance = 0,
        at = 0;
      for (let i = 0; i < z.length; i++)
        for (let j = i; j < z.length; j++)
          distance +=
            z[i] * z[j] * (annual ? model.precision[i][j] : model.upper[at++]) * (i === j ? 1 : 2);
      return { squared_distance: +distance.toFixed(4), similar: distance <= model.cutoff };
    }
    const baseline = { ...d.baseline, ...extended(0) };
    const historical = analog(baseline);
    const rows = [];
    for (const [sc, years] of Object.entries(d.projections)) {
      if (scenario && sc !== scenario) continue;
      for (const [year, original] of Object.entries(years)) {
        const index =
          1 +
          4 * ["ssp126", "ssp245", "ssp370", "ssp585"].indexOf(sc) +
          ["2020-2039", "2040-2059", "2060-2079", "2080-2099"].indexOf(year);
        const values = { ...original, ...extended(index) };
        if (period && year !== period) continue;
        const change = {},
          outside = [];
        for (const [k, v] of Object.entries(values)) {
          change[k] = v == null || baseline[k] == null ? null : +(v - baseline[k]).toFixed(2);
          if (v != null && p?.range?.[k]) {
            const [low, , high] = p.range[k];
            if (v < low || v > high)
              outside.push({ indicator: k, side: v < low ? "below" : "above" });
          }
        }
        rows.push({
          analog: analog(values),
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
      baseline,
      model: annual ? "annual" : "seasonal",
      indicator_count: annual ? 6 : 34,
      baseline_period: "1995-2014",
      projections: rows,
      symbol: sym || null,
      climate_screen: model
        ? {
            baseline: historical,
            training_cells: model.n,
            spatial_auc: model.auc,
            cutoff: model.cutoff,
            method:
              "Regularized squared Mahalanobis distance. Similar means within the 90th percentile of geographically held-out occurrence distances. AUC compares presences to background, not survival. See methods.",
          }
        : null,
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
        "us",
        "outlook",
        "photos",
        "checklist",
        "field",
        "climate",
        "local",
        "benchmark",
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
      const edition = opt("evidence", /^(original|atlas|season)$/),
        original = edition === "original",
        literal = opt("color_mode", /^literal$/),
        color = lower(opt("color")),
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
      const [evidence, atlas, regional, updates] = await Promise.all([
        bin("field/flags"),
        original ? null : bin(edition === "atlas" ? "atlas/flags" : "season/flags"),
        bin("regional"),
        edition ? {} : meta("fine/ohio"),
      ]);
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
      let total = 0;
      const result = [];
      for (const [key, usda_symbol, name, common_name, rank, habits, a, flags] of regional) {
        if (location && !location.has(key)) continue;
        const f = evidence[usda_symbol],
          e = atlas?.[usda_symbol];
        const photo_count = e?.[0] ?? f?.[0] ?? 0;
        if (photo && !photo_count) continue;
        const hasMonth = (arr) =>
          !!month &&
          (state ? [arr?.[state]] : Object.values(arr || {})).some((m) => m & (1 << (month - 1)));
        const extra = updates[usda_symbol]?.name === name ? updates[usda_symbol] : null;
        const reviewed = !!(extra?.june && month === 6 && (!state || state === "OH"));
        const specimens = hasMonth(f?.[1]),
          community = hasMonth(e?.[1]);
        const additional = !!(month && (!state || state === "OH") && e?.[7] & (1 << (month - 1)));
        if (month && !specimens && !community && !additional && !reviewed) continue;
        if (q && !lower(name).startsWith(q) && !lower(common_name).startsWith(q)) continue;
        if (habit && !habits.some((h) => lower(h) === habit)) continue;
        if (
          listing &&
          !flags?.some(([s, l]) => s === listing && (!locality || lower(l) === locality))
        )
          continue;
        if (
          (color &&
            lower(a?.flower_color) !== color &&
            lower(e?.[2]) !== color &&
            !e?.[8]?.includes(color) &&
            !extra?.colors?.includes(color) &&
            (literal || !e?.[6]?.includes(color))) ||
          (shade && lower(a?.shade_tolerance) !== shade) ||
          (bloom && lower(a?.bloom_period) !== bloom) ||
          (drought && lower(a?.drought_tolerance) !== drought)
        )
          continue;
        if (ph && (a?.ph_min == null || a.ph_max == null || a.ph_min > +ph || a.ph_max < +ph))
          continue;
        if (minF && (a?.temperature_min_f == null || a.temperature_min_f > +minF)) continue;
        if (total++ < offset || result.length >= limit) continue;
        result.push({
          usda_symbol,
          name,
          common_name,
          rank,
          habits,
          ...location?.get(key),
          photo_count,
          photo_link_count: e?.[3] || 0,
          study_color: e?.[2] || null,
          color_subjectivity: e?.[5] || null,
          supplement: extra,
          reported_colors: e?.[8] || [],
          extension_colors: e?.[9] || null,
          color_match: !color
            ? null
            : lower(a?.flower_color) === color
              ? "USDA"
              : lower(e?.[2]) === color
                ? "study"
                : e?.[8]?.includes(color)
                  ? "description"
                  : extra?.colors?.includes(color)
                    ? "reference"
                    : "color family",
          flowering_filter: month
            ? {
                month,
                scope: state || "all sampled regions",
                specimens,
                community,
                additional,
                reviewed,
              }
            : null,
          bloom_period: a?.bloom_period ?? null,
          flower_color: a?.flower_color ?? null,
          drought_tolerance: a?.drought_tolerance ?? null,
          temperature_min_f: a?.temperature_min_f ?? null,
        });
      }
      return {
        total,
        items: result,
        next_offset: offset + result.length < total ? offset + limit : null,
      };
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
      { release, edition: "fine-4", sources: prefix + "sources", data },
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
