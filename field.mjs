import { lookup } from "./lookup.mjs";
const $ = (s) => document.querySelector(s),
  out = $("#results"),
  controls = $("#controls");
const root = new URL("./v1/", location.href).href,
  api = "https://harvest.altared.org/api/public/v1/";
const get = (p) => lookup(new URL(api + p), root);
const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const link = (url, name) => '<a href="' + esc(url) + '">' + esc(name) + "</a>";
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const keys = {
  mean_c: "Mean air °C",
  precip_mm: "Rain & snow mm",
  frost_days: "Frost days",
  hot35_days: "Days ≥35°C",
  growing_days: "Growing days",
  coldest_c: "Annual low °C",
};
const units = Object.keys(keys),
  fmt = (v) => (v == null ? "—" : Number(v.toFixed(1)).toLocaleString("en-US"));
const input = (name, label, placeholder = "", value = "", extra = "") =>
  "<label>" +
  label +
  '<input name="' +
  name +
  '" maxlength="90" value="' +
  esc(value) +
  '" placeholder="' +
  esc(placeholder) +
  '" ' +
  extra +
  "></label>";
const select = (name, label, options, value = "") =>
  "<label>" +
  label +
  '<select name="' +
  name +
  '">' +
  Object.entries(options)
    .map(
      ([k, v]) =>
        '<option value="' +
        esc(k) +
        '" ' +
        (k === value ? "selected" : "") +
        ">" +
        esc(v) +
        "</option>",
    )
    .join("") +
  "</select></label>";
const any = { "": "Any" },
  form = (id, fields, submit) =>
    '<form id="' +
    id +
    '">' +
    fields +
    "<button>" +
    submit +
    "</button></form>";
function bind(id, fn) {
  $("#" + id).onsubmit = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    for (let [k, v] of new FormData(e.target)) {
      if (v.trim()) params.set(k, v.trim());
    }
    fn(params);
  };
}
function go(hash) {
  if (location.hash === "#" + hash) render();
  else location.hash = hash;
}
let turn = 0;
function show(v, t) {
  if (turn === t) out.innerHTML = v;
}
function picture(p) {
  const url = new URL(p.url);
  if (
    url.origin !== "https://inaturalist-open-data.s3.amazonaws.com" ||
    !url.pathname.startsWith("/photos/")
  )
    return "";
  const lic = { "cc-by": "by/4.0", "cc-by-sa": "by-sa/4.0", cc0: "zero/1.0" }[
    p.license
  ];
  if (!lic) return "";
  return (
    '<figure><a href="https://www.inaturalist.org/photos/' +
    Number(p.id) +
    '"><img referrerpolicy="no-referrer" loading="lazy" src="' +
    esc(p.url) +
    '" alt="Reference photograph, open the credited original"></a><figcaption>' +
    esc(p.credit) +
    " · " +
    link(
      "https://www.inaturalist.org/photos/" + Number(p.id),
      p.license.toUpperCase() + " · check original license",
    ) +
    "</figcaption></figure>"
  );
}
function cards(rows) {
  return (
    '<div class="grid">' +
    rows
      .map(
        (x) =>
          '<a class="result" href="#plant/' +
          esc(x.symbol || x.usda_symbol) +
          '"><b>' +
          esc(x.name) +
          "</b><span>" +
          esc(x.common || x.common_name || x.family) +
          "</span><small>" +
          esc(
            [
              x.symbol || x.usda_symbol,
              x.regional ? "County records" : "",
              x.flower ? "Bloom months" : "",
              x.photo || x.photo_count ? "Photo" : "",
              x.lifeform,
              x.bloom_period,
            ]
              .filter(Boolean)
              .join(" · "),
          ) +
          "</small></a>",
      )
      .join("") +
    "</div>"
  );
}
function flower(d) {
  if (!d.months)
    return "<p>No linked flowering specimens for this name. Missing data cannot rule out bloom.</p>";
  const data = { "All records": d.months, ...d.flowering };
  return (
    '<div class="line">' +
    select(
      "scope",
      "Specimen location",
      Object.fromEntries(
        Object.keys(data)
          .sort()
          .map((k) => [k, k]),
      ),
      "All records",
    ) +
    '</div><div class="months" id="bars"></div><small>Flowering specimens by collection month. A dash means no linked observation. Counts reflect collector activity as well as plant biology.</small>'
  );
}
async function plant(id, t) {
  const d = await get("field/" + id);
  const r = d.regional ? await get("regional/" + id) : null;
  if (turn !== t) return;
  const c = r?.characteristics || {},
    symbol = id.replace(/^us-/, "");
  const attrs = {
    "Growth habit": r?.growth_habits?.map((x) => x.growth_habit).join(", "),
    Duration: d.duration?.join(", "),
    "Life form": d.lifeform,
    "Kew climate": d.climate,
    "Flower color": c.flower_color,
    "Bloom season": c.bloom_period,
    "Shade tolerance": c.shade_tolerance,
    "Drought tolerance": c.drought_tolerance,
    "Growth rate": c.growth_rate,
    "Moisture use": c.moisture_use,
    "Mature height (ft)": c.height_mature_ft,
    "Minimum °F": c.temperature_min_f,
    "Soil pH minimum": c.ph_min,
    "Soil pH maximum": c.ph_max,
    "Frost-free days required": c.frost_free_days_min,
    "Minimum precipitation (in)": c.precipitation_min_in,
    "Maximum precipitation (in)": c.precipitation_max_in,
    "Minimum root depth (in)": c.root_depth_min_in,
    "Soil fertility": c.fertility_requirement,
    "Salt tolerance": c.salinity_tolerance,
    "Fire tolerance": c.fire_tolerance,
    "Propagation methods": Object.entries(c)
      .filter(([k, v]) => k.startsWith("propagated_by_") && v === 1)
      .map(([k]) => k.slice(14).replaceAll("_", " "))
      .join(", "),
    "Cold stratification":
      c.cold_stratification_required == null
        ? null
        : c.cold_stratification_required
          ? "Required"
          : "Not required",
  };
  const rows = Object.entries(attrs).filter(([, v]) => v != null && v !== "");
  show(
    '<article><div class="eyebrow">' +
      esc(d.family) +
      " · " +
      esc(id) +
      "</div><h2>" +
      esc(d.name) +
      "</h2><p>" +
      esc([d.common, d.authors].filter(Boolean).join(" · ")) +
      '</p><div class="line">' +
      link(api + "field/" + id, "Field JSON") +
      (r ? link("./#regional/" + id, "Regional profile") : "") +
      (d.checklist ? link("./#usda/" + symbol, "USDA checklist") : "") +
      (d.kew_id ? link("./#names/" + d.kew_id, "Kew record") : "") +
      "</div><section><h3>Bloom calendar</h3>" +
      flower(d) +
      "</section><section><h3>Growing characteristics</h3>" +
      (rows.length
        ? "<table>" +
          rows
            .map(
              ([k, v]) => "<tr><th>" + k + "</th><td>" + esc(v) + "</td></tr>",
            )
            .join("") +
          "</table>"
        : "<p>No matched characteristics.</p>") +
      (d.match ? "<small>Kew match · " + esc(d.match) + "</small>" : "") +
      "</section>" +
      (d.regional
        ? "<section><h3>Recorded growing environments</h3><p>" +
          d.reported_counties +
          " county records. County-level climate and zone counts describe recorded locations. They are not planting requirements.</p>" +
          (d.range
            ? "<table><tr><th>1995–2014</th><th>P10</th><th>Median</th><th>P90</th></tr>" +
              units
                .map(
                  (k) =>
                    "<tr><th>" +
                    keys[k] +
                    "</th>" +
                    d.range[k].map((v) => "<td>" + fmt(v) + "</td>").join("") +
                    "</tr>",
                )
                .join("") +
              "</table>"
            : "<p>Fewer than ten climate samples. No percentile comparison.</p>") +
          (d.zones
            ? "<details><summary>Hardiness zones by county count</summary>" +
              esc(
                Object.entries(d.zones)
                  .map(([a, b]) => a + " (" + b + ")")
                  .join(" · "),
              ) +
              "</details>"
            : "") +
          "<p>" +
          link("#climate?symbol=" + id, "Compare with projected climate →") +
          "</p></section>"
        : "") +
      '<section><h3>Reference photographs</h3><div id="pics" class="grid">' +
      (d.photos || []).map(picture).join("") +
      '</div><p id="msg">' +
      (d.photos?.length
        ? "Open the source to verify the taxon and license."
        : "No open photo indexed.") +
      "</p>" +
      (d.taxon_id
        ? '<button id="more">Check iNaturalist for more photos</button><p><small>Requests public taxon ' +
          Number(d.taxon_id) +
          " from iNaturalist. Only exact name matches with CC0, CC BY or CC BY-SA licenses are displayed.</small></p>"
        : "") +
      "</section></article>",
    t,
  );
  if (d.months) {
    const picker = $("select[name=scope]");
    picker.onchange = () => {
      $("#bars").innerHTML = (d.flowering[picker.value] || d.months)
        .map(
          (n, i) =>
            '<div class="month ' +
            (n ? "yes" : "") +
            '">' +
            months[i] +
            "<b>" +
            (n || "—") +
            "</b></div>",
        )
        .join("");
    };
    picker.onchange();
  }
  if ($("#more"))
    $("#more").onclick = async (e) => {
      e.target.disabled = true;
      $("#msg").textContent = "Checking the public catalog…";
      try {
        const res = await fetch(
          "https://api.inaturalist.org/v1/taxa/" + Number(d.taxon_id),
          {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(12000),
          },
        );
        if (!res.ok) throw Error();
        const item = (await res.json()).results[0];
        if (turn !== t) return;
        const more =
          item.name === d.name
            ? item.taxon_photos
                .map((r) => r.photo)
                .filter(
                  (p) =>
                    !d.photos.some((x) => x.id === p.id) &&
                    p.medium_url &&
                    p.attribution,
                )
                .map((p) =>
                  picture({
                    url: p.medium_url,
                    id: p.id,
                    credit: p.attribution,
                    license: p.license_code,
                  }),
                )
                .join("")
            : "";
        $("#pics").insertAdjacentHTML("beforeend", more);
        $("#msg").textContent = more
          ? "Added matching iNaturalist references."
          : "No additional exact-match photos with supported licenses.";
      } catch {
        if (turn === t) {
          $("#msg").textContent =
            "The photo service is unavailable. Try again later.";
          e.target.disabled = false;
        }
      }
    };
}
function photoID(t) {
  controls.innerHTML =
    '<article><h2>Identify a plant</h2><p>Choose a clear JPEG, PNG or WebP of one plant. The image stays on this device. The first run downloads about 15 MB of model and browser files.</p><label>Plant photograph<input type="file" id="file" accept="image/jpeg,image/png,image/webp"></label><img id="preview" alt="Your selected plant"><button id="run" disabled>Identify on this device</button><p><small>Google AIY Plants V1 · 2,101 possible plant labels. Plants outside that list can receive strong incorrect scores. Never infer edibility or safety from a suggestion.</small></p></article>';
  const img = $("#preview"),
    run = $("#run");
  $("#file").onchange = async (e) => {
    run.disabled = true;
    img.removeAttribute("src");
    out.innerHTML = "";
    const file = e.target.files[0];
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 20000000
    ) {
      out.textContent = "Choose a JPEG, PNG or WebP under 20 MB.";
      return;
    }
    const url = URL.createObjectURL(file);
    img.src = url;
    try {
      await img.decode();
      run.disabled = false;
    } catch {
      if (t === turn) out.textContent = "Could not decode this photo.";
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  run.onclick = async () => {
    run.disabled = true;
    $("#file").disabled = true;
    out.textContent = "Running the model locally…";
    try {
      const { identify } = await import("./identify.mjs");
      const r = await identify(img);
      show(
        "<h2>" +
          (!r.suggestions.length
            ? "No confident suggestions. Try a clearer view of a flower or leaf."
            : r.uncertain
              ? "Uncertain match"
              : "Possible matches") +
          '</h2><p>Scores rank candidates and can be wrong. Compare leaves, flowers and range before accepting a name.</p><div class="grid">' +
          r.suggestions
            .map(
              (x) =>
                '<a class="result" href="#browse?q=' +
                encodeURIComponent(x.name) +
                '"><b>' +
                esc(x.name) +
                "</b><span>Score " +
                x.score.toFixed(3) +
                " · Search checklist →</span></a>",
            )
            .join("") +
          "</div>",
        t,
      );
    } catch (e) {
      show(
        "Unable to run the model. Check your connection and WebAssembly support, then try again.",
        t,
      );
      console.warn(e.message);
    } finally {
      if (turn === t) {
        run.disabled = false;
        $("#file").disabled = false;
      }
    }
  };
}
async function climate(p, t) {
  const id = p.get("county") || "48453",
    sym = (p.get("symbol") || "").toUpperCase().replace(/^US-/, "us-"),
    sc = p.get("scenario") || "ssp245";
  controls.innerHTML =
    "<p>Compare county climate across four future periods. Start with a county name or ZIP, or enter a five-digit county code. The default example is Travis County, Texas.</p>" +
    form(
      "locate",
      input(
        "place",
        "County name or ZIP",
        "Try Franklin or 78701",
        "",
        "required",
      ),
      "Find county",
    ) +
    '<div id="locations" class="line" aria-live="polite" style="margin-block:12px"></div>' +
    form(
      "scenario",
      input(
        "county",
        "County FIPS",
        "48453",
        id,
        'required pattern="[0-9]{5}" inputmode="numeric"',
      ) +
        input("symbol", "Field symbol", "ECPU", sym) +
        select(
          "scenario",
          "Emissions scenario",
          {
            ssp126: "SSP1–2.6",
            ssp245: "SSP2–4.5",
            ssp370: "SSP3–7.0",
            ssp585: "SSP5–8.5",
          },
          sc,
        ),
      "Compare",
    );
  bind("locate", async (params) => {
    const place = params.get("place");
    if (!place) return;
    const locations = $("#locations");
    locations.textContent = "Looking up counties…";
    try {
      const matches = /^[0-9]{5}$/.test(place)
        ? (await get("zip/" + place)).counties
        : (
            await get(
              "counties?limit=100&q=" +
                encodeURIComponent(place.replace(/ county$/i, "")),
            )
          ).items;
      if (turn !== t) return;
      if (!matches.length) throw Error();
      locations.replaceChildren();
      for (const c of matches) {
        const a = document.createElement("a");
        a.href =
          "#climate?" +
          new URLSearchParams({
            county: c.county_fips,
            scenario: $("#scenario select").value,
            symbol: $("#scenario input[name=symbol]").value.trim(),
          });
        a.textContent =
          c.county_name + ", " + c.state_code + " · " + c.county_fips;
        locations.append(a);
      }
    } catch {
      locations.textContent =
        "No county could be loaded. Check the name or ZIP and try again.";
    }
  });
  bind("scenario", (params) => go("climate?" + params));
  const path =
    "climate/" +
    encodeURIComponent(id) +
    "?" +
    new URLSearchParams({ scenario: sc, ...(sym ? { symbol: sym } : {}) });
  const d = await get(path);
  const cells = units
    .map(
      (k) =>
        "<tr><th>" +
        keys[k] +
        "</th><td>" +
        fmt(d.baseline[k]) +
        "</td>" +
        d.projections
          .map(
            (r) =>
              '<td class="' +
              (r.outside?.some((o) => o.indicator === k) ? "flag" : "") +
              '">' +
              fmt(r.values[k]) +
              (r.outside?.some((o) => o.indicator === k) ? " *" : "") +
              "</td>",
          )
          .join("") +
        "</tr>",
    )
    .join("");
  show(
    '<article><div class="eyebrow">CMIP6 · ' +
      esc(sc.toUpperCase()) +
      "</div><h2>" +
      esc(d.county) +
      ", " +
      d.state +
      "</h2><p>Nearest 0.25° grid point to the county center · " +
      d.grid_lat +
      "°, " +
      d.grid_lon +
      '°. Model ensemble medians.</p><div class="scroll"><table><tr><th>Period start</th><th>1995</th>' +
      d.projections
        .map((r) => "<th>" + r.period.slice(0, 4) + "</th>")
        .join("") +
      "</tr>" +
      cells +
      "</table></div><p><small>Each column covers 20 years. Growing days use the model’s 5°C growing-season definition. Annual low is the modeled coldest daily minimum.</small></p>" +
      (sym
        ? "<h3>" +
          link("#plant/" + sym, sym) +
          " · historical comparison</h3>" +
          (d.p10_median_p90
            ? "<p>* Outside the 10th–90th percentile range across " +
              d.historical_counties +
              " recorded county points in 1995–2014. Local conditions and survival can differ from these historical ranges.</p>"
            : "<p>Too few matched counties for a comparison.</p>")
        : "") +
      link(api + path, "See full values and changes in JSON") +
      "</article>",
    t,
  );
}
async function render() {
  const t = ++turn;
  const [page, query] = location.hash.slice(1).split("?"),
    p = new URLSearchParams(query),
    [mode, id] = page.split("/"),
    regional = mode === "region";
  document
    .querySelectorAll("#tabs a")
    .forEach((a) =>
      a.classList.toggle("active", a.hash === "#" + (mode || "browse")),
    );
  controls.innerHTML = "";
  out.textContent = "Loading records…";
  try {
    if (mode === "identify") {
      out.innerHTML = "";
      photoID(t);
      return;
    }
    if (mode === "climate") {
      await climate(p, t);
      return;
    }
    if (mode === "plant" && id) {
      controls.innerHTML = link("#browse", "← US checklist");
      if (!/^(us-)?[A-Z0-9-]{1,20}$/.test(id)) throw { status: 400 };
      await plant(id, t);
      return;
    }
    if (!regional && !p.size && !location.hash.includes("?"))
      p.set("q", "Echinacea");
    const val = (k) => p.get(k) || "";
    const q = input("q", "Name", "Try Echinacea", val("q"));
    const photo = select(
      "photo",
      "Photographs",
      { ...any, true: "Open photo" },
      val("photo"),
    );
    if (regional) {
      const states = Object.fromEntries(
        "AK AL AR AS AZ CA CO CT DC DE FL GA GU HI IA ID IL IN KS KY LA MA MD ME MI MN MO MP MS MT NC ND NE NH NJ NM NV NY OH OK OR PA PR RI SC SD TN TX UT VA VI VT WA WI WV WY"
          .split(" ")
          .map((s) => [s, s]),
      );
      controls.innerHTML =
        "<p>Filter county records by plant traits and documented bloom months. " +
        link(
          "#region?state=OH&nativity=Native&habit=Forb%2Fherb&color=Purple&month=6&photo=true",
          "Try purple Ohio wildflowers in June →",
        ) +
        "</p>" +
        form(
          "region",
          q +
            select("state", "State", { ...any, ...states }, val("state")) +
            select(
              "month",
              "Flowering month",
              {
                ...any,
                ...Object.fromEntries(months.map((m, i) => [i + 1, m])),
              },
              val("month"),
            ) +
            select(
              "nativity",
              "Nativity",
              {
                ...any,
                Native: "Native",
                Introduced: "Introduced",
                Both: "Both",
              },
              val("nativity"),
            ) +
            select(
              "habit",
              "Habit",
              {
                ...any,
                "Forb/herb": "Forb / herb",
                Tree: "Tree",
                Shrub: "Shrub",
                Vine: "Vine",
                Graminoid: "Graminoid",
              },
              val("habit"),
            ) +
            input("color", "Flower color", "Purple", val("color")) +
            photo,
          "Find plants",
        ) +
        '<p class="muted">A state limits the bloom observations to that state. Nativity needs a state. Missing traits exclude a record when filtered. Connecticut lacks county observations.</p>';
    } else {
      controls.innerHTML =
        "<p>35,315 accepted USDA species records · 34,545 distinct scientific names. This checklist includes nonvascular plants and territories. A listing alone does not confirm a local occurrence.</p>" +
        form(
          "browse",
          q +
            input("family", "Family", "Asteraceae", val("family")) +
            select(
              "flower",
              "Bloom data",
              { ...any, true: "Has observations" },
              val("flower"),
            ) +
            photo,
          "Search",
        ) +
        "<p>" +
        link("#plant/ECPU", "Purple coneflower") +
        "　" +
        link("#plant/ACRU", "Red maple") +
        "　" +
        link("#plant/QUAL", "White oak") +
        "</p>";
    }
    const tab = regional ? "region" : "browse";
    bind(tab, (x) => go(tab + "?" + x));
    if (regional && p.has("nativity") && !p.has("state")) {
      show("Choose a state to filter by nativity.", t);
      return;
    }

    p.set("limit", "18");
    const path = (regional ? "regional?" : "checklist?") + p;
    const d = await get(path);
    const pageLink = (offset, label) => {
      const params = new URLSearchParams(p);
      params.set("offset", offset);
      return link("#" + tab + "?" + params, label);
    };
    const off = Number(p.get("offset") || 0);
    show(
      '<div class="line spaced"><h3>' +
        (d.total == null
          ? "Regional results"
          : d.total + " checklist matches") +
        "</h3>" +
        link(api + path, "View JSON") +
        "</div>" +
        (d.items.length
          ? cards(d.items)
          : "<p>No matching evidence. Try fewer filters or a shorter prefix.</p>") +
        '<p class="line">' +
        (off ? pageLink(Math.max(0, off - 18), "← Previous") : "") +
        (d.next_offset ? pageLink(d.next_offset, "Next →") : "") +
        "</p>",
      t,
    );
  } catch (e) {
    show(
      e.status === 400
        ? "Check the filter values and try again."
        : e.status === 404
          ? "No record for this code. Check the field symbol or county FIPS."
          : "Unable to load the archive. Check your connection and retry.",
      t,
    );
  }
}
window.addEventListener("hashchange", () => {
  scrollTo(0, 0);
  render();
});
render();
