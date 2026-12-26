import { lookup } from "./lookup.mjs?v=4";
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
              x.flower_color && "USDA " + x.flower_color,
              x.study_color && "Model " + x.study_color,
              x.reported_colors?.length &&
                "Description · " + x.reported_colors.join(", "),
              x.supplement?.colors &&
                "Reference · " + x.supplement.colors.join(", "),
              x.flowering_filter?.reviewed && "Ohio · open flowers reviewed",
              x.extension_colors && "Extension · " + x.extension_colors,
              x.color_match === "color family" && "Shade or grouped color",
              x.flowering_filter?.additional && "Ohio archive",
              x.flowering_filter?.specimens && "Specimen",
              x.flowering_filter?.community && "iNaturalist",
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
  if (
    !d.months &&
    !d.community_months &&
    !d.extra_mask &&
    !d.oh_vouchers?.length &&
    !d.oh_archive_only?.some(Boolean)
  )
    return "<p>No linked flowering records for this name. Missing data cannot rule out bloom.</p>";
  const data = {
    "All records": d.months,
    ...d.flowering,
    ...d.community_flowering,
    ...((d.supplement?.colors
      ? "<p>Reported flower colors · " +
        esc(d.supplement.colors.join(", ")) +
        " · " +
        link(d.supplement.url, d.supplement.credit) +
        ". Colors may be occasional or secondary.</p>"
      : "") +
      (d.supplement?.june
        ? "<p>Open flowers visible in Ohio · " +
          link(d.supplement.june.source, d.supplement.june.day) +
          " · " +
          link(d.supplement.june.photo, d.supplement.june.credit) +
          ". Visual review, separate from the annotation totals.</p>"
        : "") +
      (d.oh_archive_only?.some(Boolean) || d.oh_vouchers?.length
        ? { OH: true }
        : {})),
  };
  return (
    '<div class="line">' +
    select(
      "scope",
      "Observation location",
      Object.fromEntries(
        Object.keys(data)
          .sort()
          .map((k) => [k, k]),
      ),
      "All records",
    ) +
    '</div><h4>Herbarium specimens</h4><div class="months" id="bars"></div><h4>iNaturalist flowering observations</h4><div class="months" id="community"></div><small>A dash means no linked record. Sampling varies by place and season. The Ohio community series uses the December 2026 snapshot. Other states use records through 2023.</small>'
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
    "USDA flower color": c.flower_color,
    "Study color · machine label":
      d.study_color &&
      d.study_color + " (" + d.color_subjectivity + " subjectivity)",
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
      (d.supplement?.colors
        ? "<p>Reported flower colors · " +
          esc(d.supplement.colors.join(", ")) +
          " · " +
          link(d.supplement.url, d.supplement.credit) +
          ". Colors may be occasional or secondary.</p>"
        : "") +
      (d.supplement?.june
        ? "<p>Open flowers visible in Ohio · " +
          link(d.supplement.june.source, d.supplement.june.day) +
          " · " +
          link(d.supplement.june.photo, d.supplement.june.credit) +
          ". Visual review, separate from the annotation totals.</p>"
        : "") +
      (d.oh_archive_only?.some(Boolean)
        ? "<p>Additional Ohio records from the earlier iNaturalist study · " +
          d.oh_archive_only
            .map((x, i) => (x ? months[i] + " (" + x + ")" : ""))
            .filter(Boolean)
            .join(", ") +
          "</p>"
        : "") +
      (d.oh_vouchers?.length
        ? "<p>Ohio specimens explicitly recorded in flower in June · " +
          d.oh_vouchers
            .map((x) =>
              link(x.source, "GBIF " + x.gbif_id + " (" + x.year + ")"),
            )
            .join(", ") +
          ". These may overlap the herbarium series.</p>"
        : "") +
      (d.reported_colors?.length
        ? "<p>Floral colors from botanical descriptions · " +
          esc(d.reported_colors.join(", ")) +
          ". Can include markings and secondary colors.</p>"
        : "") +
      (d.extension
        ? "<p>" +
          link(d.extension.url, "NC State Extension") +
          " · " +
          esc(d.extension.colors) +
          "</p>"
        : "") +
      (d.botanical_traits?.wfo
        ? "<details><summary>Botanical traits from the Natural History Museum</summary><p>Text extraction can misclassify traits. " +
          link(
            "https://data.nhm.ac.uk/dataset/angiosperm-functional-traits-extracted-from-botanical-descriptions",
            "View source",
          ) +
          "</p><table>" +
          Object.entries(d.botanical_traits)
            .filter(([k]) => k !== "wfo")
            .map(
              ([k, v]) =>
                "<tr><th>" +
                esc(k.replaceAll("_", " ")) +
                "</th><td>" +
                esc(v) +
                "</td></tr>",
            )
            .join("") +
          "</table></details>"
        : "") +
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
          link("#climate?symbol=" + id, "County projections →") +
          (d.local_screen
            ? " · " + link("#local?symbol=" + id, "Local climate fit →")
            : "") +
          "</p></section>"
        : "") +
      '<section><h3>Reference photographs</h3><div id="pics" class="grid">' +
      (d.photos || []).map(picture).join("") +
      '</div><p id="msg">' +
      (d.photos?.length
        ? "Open the source to verify the taxon and license."
        : "No open photo indexed.") +
      "</p>" +
      (d.photo_count > d.photos.length
        ? '<button id="gallery">More credited photos · ' +
          d.photo_count +
          " total</button>"
        : "") +
      (d.photo_links?.length
        ? "<details><summary>" +
          d.photo_links.length +
          ' more flowering photo references</summary><p>Open the original for current identification, credit and reuse terms. These external links are separate from the licensed gallery. Fetching previews sends public observation IDs to iNaturalist.</p><button id="previewLinks">Check licenses and load previews</button><div id="previewMsg" role="status"></div><div class="line">' +
          d.photo_links
            .map((p, i) => link(p.source, "Photo " + (i + 1)))
            .join("") +
          "</div></details>"
        : "") +
      (d.taxon_id
        ? '<button id="more">Check iNaturalist for more photos</button><p><small>Requests public taxon ' +
          Number(d.taxon_id) +
          " from iNaturalist. Only exact name matches with CC0, CC BY or CC BY-SA licenses are displayed.</small></p>"
        : "") +
      "</section></article>",
    t,
  );
  if (d.months || d.community_months) {
    const picker = $("select[name=scope]");
    picker.onchange = () => {
      for (const [element, group, totals] of [
        ["#bars", d.flowering, d.months],
        ["#community", d.community_flowering, d.community_months],
      ]) {
        const values =
          picker.value === "All records" ? totals : group?.[picker.value];
        $(element).innerHTML = (values || Array(12).fill(0))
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
      }
    };
    picker.onchange();
  }
  const seen = new Set(d.photos.map((x) => Number(x.id)));
  const gallery = $("#gallery");
  let start = d.photos.length;
  if (gallery)
    gallery.onclick = async () => {
      gallery.disabled = true;
      try {
        const r = await get("photos/" + id + "?limit=12&offset=" + start);
        if (turn !== t) return;
        for (const ph of r.items) {
          if (!seen.has(ph.id))
            $("#pics").insertAdjacentHTML("beforeend", picture(ph));
          seen.add(ph.id);
        }
        start += r.items.length;
        gallery.hidden = start >= r.total;
        $("#msg").textContent =
          "Showing " + start + " of " + r.total + " credited photos.";
      } catch {
        if (turn === t)
          $("#msg").textContent = "Gallery unavailable. Try again.";
      } finally {
        gallery.disabled = false;
      }
    };
  const preview = $("#previewLinks");
  let offset = 0;
  if (preview)
    preview.onclick = async () => {
      preview.disabled = true;
      const msg = $("#previewMsg"),
        batch = d.photo_links.slice(offset, offset + 12);
      msg.textContent = "Checking photo credits…";
      try {
        const ids = batch.map((x) => Number(x.observation_id)).join(",");
        const res = await fetch(
          "https://api.inaturalist.org/v1/observations/" + ids,
          {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(18000),
          },
        );
        if (!res.ok) throw Error();
        const hits = (await res.json()).results;
        if (turn !== t) return;
        let count = 0;
        for (const item of hits) {
          if (item.quality_grade !== "research" || item.taxon?.name !== d.name)
            continue;
          for (const ph of item.photos || []) {
            if (
              !ph.attribution ||
              !ph.url ||
              seen.has(ph.id) ||
              !batch.some(
                (x) => x.observation_id === item.id && x.photo_id === ph.id,
              )
            )
              continue;
            const html = picture({
              url: ph.url.replace("/square.", "/medium."),
              id: ph.id,
              credit: ph.attribution,
              license: ph.license_code,
            });
            if (!html) continue;
            seen.add(ph.id);
            count++;
            $("#pics").insertAdjacentHTML("beforeend", html);
          }
        }
        offset += batch.length;
        msg.textContent =
          "Checked " +
          batch.length +
          " references. Added " +
          count +
          " credited previews above.";
        preview.textContent = "Check next references";
        preview.hidden = offset >= d.photo_links.length;
      } catch {
        msg.textContent =
          "Previews unavailable. You can still open the original photos below.";
      } finally {
        preview.disabled = false;
      }
    };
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
                .filter((p) => !seen.has(p.id) && p.medium_url && p.attribution)
                .map((p) => {
                  seen.add(p.id);
                  return picture({
                    url: p.medium_url,
                    id: p.id,
                    credit: p.attribution,
                    license: p.license_code,
                  });
                })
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
    "<article><h2>Identify a plant</h2><p>Choose one to three views of the same plant. Try the flower, leaves and whole plant. Images stay on this device.</p>" +
    "<details><summary>Same-photo test · results and limits</summary><p>Google AIY ranked 68 of 100 catalog names first with a single photo and 72 with a pair. The first five suggestions included 84 and 89 respectively. Southwestern Europe scored 15 of 40 first with either input. These tests cover represented names only. Training overlap is unknown.</p><p>Flora API accepts trait descriptions, so no matching photo score is available. " +
    link(api + "benchmark", "Protocol and test files") +
    "</p></details>" +
    select("model", "Identification model", {
      general: "Google AIY · 2,101 labels · about 15 MB",
      europe: "Southwestern Europe · Pl@ntNet · 7,806 classes · about 61 MB",
    }) +
    '<p id="modelNote"></p><label>Plant photographs<input type="file" multiple id="file" accept="image/jpeg,image/png,image/webp"></label><div class="grid" id="previews"></div><button id="run" disabled>Identify on this device</button><p><small>Plants outside the selected model can receive strong incorrect scores. Never infer edibility or safety from a suggestion.</small></p></article>';
  const input = $("#file"),
    run = $("#run"),
    model = $("select[name=model]"),
    images = $("#previews");
  model.onchange = () => {
    out.innerHTML = "";
    $("#modelNote").innerHTML =
      model.value === "europe"
        ? 'Use for southwestern European flora. In a 40-species test, 15 first choices matched using one or two photos. <a href="https://huggingface.co/PlantNet/mobilenetv4-conv-s-plantclef2024">Pl@ntNet model and limits</a>.'
        : "On 100 represented species, the first suggestion matched 68 with one photo and 72 with two. Model files download on first use.";
  };
  model.onchange();
  let seq = 0;
  input.onchange = async () => {
    const key = ++seq;
    run.disabled = true;
    images.replaceChildren();
    out.innerHTML = "";
    const files = [...input.files];
    if (!files.length) return;
    if (
      files.length > 3 ||
      files.some(
        (f) =>
          !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
          f.size > 20000000,
      )
    ) {
      out.textContent =
        "Choose up to three JPEG, PNG or WebP files under 20 MB each.";
      return;
    }
    try {
      for (const f of files) {
        const img = new Image(),
          url = URL.createObjectURL(f);
        img.alt = "Your plant view " + (images.children.length + 1);
        img.style.cssText = "width:100%;max-height:330px;object-fit:contain";
        try {
          img.src = url;
          await img.decode();
        } finally {
          URL.revokeObjectURL(url);
        }
        if (key !== seq) return;
        images.append(img);
      }
      run.disabled = false;
    } catch {
      if (key === seq) out.textContent = "Unable to decode the photograph.";
    }
  };
  run.onclick = async () => {
    input.disabled = run.disabled = model.disabled = true;
    out.textContent = "Running the selected model locally…";
    try {
      const { identify } = await import("./identify.mjs");
      const r = await identify([...images.children], { region: model.value });
      show(
        "<h2>" +
          (!r.suggestions.length
            ? "No suggestions"
            : r.uncertain
              ? "Uncertain match"
              : "Possible matches") +
          "</h2><p>" +
          esc(r.model) +
          " · " +
          r.photos +
          " photo(s). Scores rank alternatives and can be wrong. <a href='#region'>Check color, month and state</a>.</p><div class='grid'>" +
          r.suggestions
            .map((x) => {
              const eu = model.value === "europe",
                name = eu ? x.name.split(" ").slice(0, 2).join(" ") : x.name;
              const target = eu
                ? "https://altared-llc.github.io/harvest-data/#names?q="
                : "#browse?q=";
              return (
                '<a class="result" href="' +
                target +
                encodeURIComponent(name) +
                '"><b>' +
                esc(x.name) +
                "</b><span>Score " +
                x.score.toFixed(3) +
                " · " +
                x.agreeing_views +
                "/" +
                r.views +
                " views agree · " +
                (eu ? "World flora" : "US checklist") +
                " →</span></a>"
              );
            })
            .join("") +
          "</div>",
        t,
      );
    } catch (e) {
      show(
        "Unable to load this model. Check your connection and WebAssembly support, then try again.",
        t,
      );
      console.warn(e.message);
    } finally {
      input.disabled = run.disabled = model.disabled = false;
    }
  };
}
async function local(p, t) {
  const lat = p.get("lat") ?? "39.9612",
    lon = p.get("lon") ?? "-82.9988",
    symbol = (p.get("symbol") ?? "ECPU").toUpperCase().replace(/^US-/, "us-");
  controls.innerHTML =
    "<h2>Local climate</h2><p>Enter decimal coordinates in the contiguous US. Use a negative longitude for west. The example shows Columbus, Ohio. Coordinates appear in the URL, so round private locations.</p>" +
    form(
      "coordinates",
      input("lat", "Latitude", "39.9612", lat, 'required inputmode="decimal"') +
        input("lon", "Longitude", "-82.9988", lon, "required") +
        input("symbol", "Plant symbol · optional", "ECPU", symbol),
      "Compare periods",
    ) +
    '<p class="muted">Find symbols in the ' +
    link("#browse", "checklist") +
    ". For monthly values and weather extremes, try " +
    link("#climate", "county climate") +
    ".</p>";
  bind("coordinates", (params) => {
    if (!params.has("symbol")) params.set("symbol", "");
    go("local?" + params);
  });
  const query = new URLSearchParams({ lat, lon });
  if (symbol) query.set("symbol", symbol);
  const path = "local?" + query;
  const d = await get(path);
  const metric = (v, delta) =>
    "<td>" +
    fmt(v) +
    (delta == null
      ? ""
      : "<br><small>" + (delta > 0 ? "+" : "") + fmt(delta) + "</small>") +
    "</td>";
  const labels = {
    historical: "Baseline",
    ssp245: "SSP2–4.5",
    ssp585: "SSP5–8.5",
  };
  show(
    '<article><span class="eyebrow">NASA · 30 arcseconds</span><h2>' +
      d.grid.lat.toFixed(5) +
      ", " +
      d.grid.lon.toFixed(5) +
      "</h2><p>Nearest cell center · about 0.93 km north to south and " +
      (Math.cos((d.grid.lat * Math.PI) / 180) * 0.927).toFixed(2) +
      " km east to west.</p>" +
      (symbol
        ? "<h3>" +
          link(
            "#plant/" + encodeURIComponent(symbol),
            d.name + " · " + symbol,
          ) +
          "</h3>"
        : "") +
      '<div class="scroll"><table><thead><tr><th>Period</th><th>Daily high °C</th><th>Daily low °C</th><th>Precip. mm/yr</th>' +
      (d.screen ? "<th>Climate fit</th>" : "") +
      "</tr></thead><tbody>" +
      d.periods
        .map(
          (a) =>
            "<tr><th>" +
            labels[a.scenario] +
            "<br><small>" +
            esc(a.period) +
            "</small></th>" +
            ["mean_daily_high_c", "mean_daily_low_c", "precip_mm"]
              .map((k) => metric(a[k], a.change?.[k]))
              .join("") +
            (a.analog
              ? "<td>" + (a.analog.similar ? "Similar" : "Outside") + "</td>"
              : "") +
            "</tr>",
        )
        .join("") +
      "</tbody></table></div><p><small>Twenty-year averages. Smaller numbers show changes from 1995–2014. SSP2–4.5 represents intermediate emissions and SSP5–8.5 very high emissions.</small></p>" +
      (d.screen
        ? "<h3>How to read climate fit</h3><p>Similar means these three values fall within the historical climate threshold for this plant. The model uses " +
          d.screen.training_cells +
          " cells at recorded county centers. Spatial AUC " +
          d.screen.spatial_auc.toFixed(3) +
          " measures geographic discrimination. It cannot predict survival or confirm a local population.</p>"
        : symbol
          ? "<p>No validated local screen for this symbol. Climate values are still available.</p>"
          : "") +
      "<p>One downscaled model, ACCESS-CM2. Local terrain, soil and water can change conditions within a cell. Fine spacing does not guarantee local accuracy.</p><p>" +
      link(api + path, "Data and changes in JSON") +
      " · " +
      link(d.reference, "NASA NEX-DCP30-CMIP6") +
      "</p></article>",
    t,
  );
}

async function climate(p, t) {
  const id = p.get("county") || "48453",
    sym = (p.get("symbol") || "").toUpperCase().replace(/^US-/, "us-"),
    sc = p.get("scenario") || "ssp245";
  controls.innerHTML =
    link(
      "#local?symbol=" + encodeURIComponent(sym),
      "Compare local projections at 30 arcseconds →",
    ) +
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
  const moreKeys = {
    hottest_c: "Annual high °C",
    dry_run_days: "Longest dry spell (days)",
    wettest_5days_mm: "Wettest 5 days (mm)",
    humidity_pct: "Humidity (%)",
  };
  months.forEach((n, i) => {
    const suffix = String(i + 1).padStart(2, "0");
    moreKeys["mean_c_" + suffix] = n + " mean °C";
    moreKeys["precip_mm_" + suffix] = n + " precipitation (mm)";
  });
  const extras =
    '<details><summary>Monthly climate and weather extremes · 28 more indicators</summary><div class="scroll"><table><tr><th>Start year</th><th>1995</th>' +
    d.projections.map((r) => "<th>" + r.period.slice(0, 4) + "</th>").join("") +
    "</tr>" +
    Object.entries(moreKeys)
      .map(
        ([k, v]) =>
          "<tr><th>" +
          v +
          "</th><td>" +
          fmt(d.baseline[k]) +
          "</td>" +
          d.projections
            .map((r) => "<td>" + fmt(r.values[k]) + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</table></div></details>";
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
      extras +
      (d.climate_screen
        ? '<section><h3>Climate similarity</h3><p>How closely do 34 climate indicators in this county resemble the climates where the plant was recorded?</p><div class="scroll"><table><tr><th>Period</th><th>Climate match</th><th>Distance²</th></tr>' +
          [
            ["1995–2014", d.climate_screen.baseline],
            ...d.projections.map((row) => [row.period, row.analog]),
          ]
            .map(
              ([date, a]) =>
                "<tr><th>" +
                esc(date) +
                "</th><td>" +
                (!a
                  ? "Unavailable"
                  : a.similar
                    ? "Similar"
                    : "Outside typical range") +
                "</td><td>" +
                fmt(a?.squared_distance) +
                "</td></tr>",
            )
            .join("") +
          "</table></div><p>Lower distances mean a closer match. The cutoff is " +
          d.climate_screen.cutoff.toFixed(2) +
          " across " +
          d.climate_screen.training_cells +
          " distinct grid cells. Spatial test AUC " +
          d.climate_screen.spatial_auc.toFixed(3) +
          " measures how well the model distinguishes recorded locations from background climates. It cannot predict survival.</p></section>"
        : sym
          ? "<p>Climate similarity unavailable. The model needs enough distinct locations and must pass geographic testing.</p>"
          : "") +
      "<p>" +
      link(
        "#outlook?county=" +
          encodeURIComponent(id) +
          "&scenario=" +
          encodeURIComponent(sc),
        "Compare plants recorded in this county →",
      ) +
      "</p>" +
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
    if (mode === "local") {
      await local(p, t);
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
    if (mode === "outlook") {
      const county = p.get("county") || "48453";
      const scenarios = {
        ssp126: "SSP1–2.6",
        ssp245: "SSP2–4.5",
        ssp370: "SSP3–7.0",
        ssp585: "SSP5–8.5",
      };
      const windows = ["2020-2039", "2040-2059", "2060-2079", "2080-2099"];
      const trends = {
        similar: "Similar in both periods",
        loss: "Moves outside range",
        gain: "Moves into range",
        outside: "Outside both periods",
      };
      controls.innerHTML =
        "<p>Compare the 1995–2014 climate with a future scenario for locally recorded plants that passed geographic testing. Changes describe climate similarity. They do not predict local disappearance or survival. " +
        link(
          "#climate?county=" + encodeURIComponent(county),
          "Find a county by ZIP →",
        ) +
        "</p>" +
        form(
          "outlook",
          input(
            "county",
            "County FIPS",
            "48453",
            county,
            'required pattern="[0-9]{5}"',
          ) +
            input("q", "Plant name or symbol", "Try oak", p.get("q")) +
            select(
              "scenario",
              "Scenario",
              scenarios,
              p.get("scenario") || "ssp245",
            ) +
            select(
              "period",
              "Future period",
              Object.fromEntries(windows.map((w) => [w, w])),
              p.get("period") || windows[1],
            ) +
            select(
              "nativity",
              "County status",
              {
                ...any,
                Native: "Native",
                Introduced: "Introduced",
                Both: "Both",
              },
              p.get("nativity"),
            ) +
            select(
              "change",
              "Climate comparison",
              { ...any, ...trends },
              p.get("change"),
            ),
          "Compare plants",
        );
      bind("outlook", (x) => go("outlook?" + x));
      if (!/^\d{5}$/.test(county)) throw { status: 400 };
      const args = new URLSearchParams(p);
      args.delete("county");
      args.set("limit", 18);
      const path = "outlook/" + county + "?" + args,
        d = await get(path),
        off = Number(p.get("offset") || 0);
      function page(n, label) {
        const q = new URLSearchParams(p);
        q.set("offset", n);
        return link("#outlook?" + q, label);
      }
      show(
        '<div class="line spaced"><h3>' +
          fmt(d.total) +
          " matches · " +
          esc(d.period) +
          "</h3>" +
          link(api + path, "View JSON") +
          '</div><div class="grid">' +
          d.items
            .map(
              (x) =>
                '<a class="result" href="#climate?county=' +
                county +
                "&amp;scenario=" +
                esc(d.scenario) +
                "&amp;symbol=" +
                esc(x.symbol) +
                '"><small>' +
                esc(trends[x.change]) +
                "</small><b>" +
                esc(x.name) +
                "</b><span>" +
                esc(x.common || x.symbol) +
                "</span><small>" +
                esc(x.nativity) +
                " · Spatial AUC " +
                x.spatial_auc.toFixed(3) +
                "</small></a>",
            )
            .join("") +
          '</div><p class="line">' +
          (off ? page(Math.max(0, off - 18), "← Previous") : "") +
          (d.next_offset ? page(d.next_offset, "Next →") : "") +
          "</p>",
        t,
      );
      return;
    }
    if (mode === "us") {
      controls.innerHTML =
        "<p>Explore US plant records in GBIF. Counts include observations and specimens, which can include cultivated plants or misidentifications. Use the flower finder for native status.</p>" +
        form(
          "occurrences",
          input("q", "Scientific name or GBIF key", "Echinacea", p.get("q")) +
            input("family", "Family", "Asteraceae", p.get("family")) +
            select(
              "phylum",
              "Plant group",
              { ...any, Tracheophyta: "Vascular plants" },
              p.get("phylum"),
            ) +
            select(
              "min_records",
              "Record minimum",
              {
                1: "One or more",
                2: "Two or more",
                10: "Ten or more",
                100: "100 or more",
              },
              p.get("min_records"),
            ),
          "Find records",
        );
      bind("occurrences", (x) => go("us?" + x));
      p.set("limit", 18);
      const path = "us?" + p,
        d = await get(path),
        off = Number(p.get("offset") || 0);
      function page(n, label) {
        const q = new URLSearchParams(p);
        q.set("offset", n);
        return link("#us?" + q, label);
      }
      show(
        '<div class="line spaced"><h3>' +
          fmt(d.total) +
          " species with US records</h3>" +
          link(api + path, "View JSON") +
          '</div><div class="grid">' +
          d.items
            .map(
              (x) =>
                '<article class="result"><b>' +
                esc(x.name) +
                "</b><span>" +
                esc([x.family, x.phylum].filter(Boolean).join(" · ")) +
                "</span>" +
                link(x.occurrences, fmt(x.records) + " records ↗") +
                link(x.source, "GBIF " + x.gbif_key) +
                (x.field_symbol
                  ? link(
                      "#plant/" + x.field_symbol,
                      "Matched name in field guide →",
                    )
                  : "") +
                "</article>",
            )
            .join("") +
          '</div><p class="line">' +
          (off ? page(Math.max(0, off - 18), "← Previous") : "") +
          (d.next_offset ? page(d.next_offset, "Next →") : "") +
          "</p>",
        t,
      );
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
        " · " +
        link(
          "#region?state=OH&nativity=Native&habit=Forb%2Fherb&color=Purple&month=6&photo=true&color_mode=literal",
          "Standalone labels only →",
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
            select(
              "evidence",
              "Evidence",
              {
                "": "All sources",
                season: "Season 3 · previous index",
                atlas: "Atlas 2",
                original: "Field 1 · original index",
              },
              val("evidence"),
            ) +
            select(
              "color_mode",
              "Color matching",
              {
                "": "Include shades and grouped colors",
                literal: "Standalone color labels",
              },
              val("color_mode"),
            ) +
            photo,
          "Find plants",
        ) +
        '<p class="muted">All sources includes secondary markings, shade descriptions and grouped labels such as purple/lavender. Use standalone labels to omit those grouped and compound matches. Model labels and extracted traits can be wrong. A state limits bloom observations to that state. Nativity needs a state. Missing traits exclude a record when filtered. Connecticut lacks county observations.</p>';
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
          : fmt(d.total) +
            (regional ? " regional matches" : " checklist matches")) +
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
          ? mode === "local"
            ? "No land cell or plant for this request. Check the coordinates and symbol."
            : "No records for this code or comparison. Check the field symbol or county FIPS."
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
