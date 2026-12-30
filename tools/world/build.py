#!/usr/bin/env python3
"""Builds v1/world/: every accepted plant species on earth, sorted into categories and linked to 3D models.

    python3 -I tools/world/build.py harvest.sqlite gbif/ catalog.json [homestead-output.js]

harvest.sqlite  the core database from the GitHub release
gbif/           families.json (class and order of each family) and bryo.json (mosses, liverworts, hornworts),
                made by tools/world/fetch_gbif.py
catalog.json    the ProcThreeTree species catalog, made by ALTARED Homestead's tools/catalog/export.cjs

Nothing is guessed silently. A category worked out from a species' relatives is marked as inferred; a climate or form
that no source records stays empty.
"""
import base64, collections, gzip, hashlib, json, re, sqlite3, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "v1/world"
CAT = collections.OrderedDict([
    ("T", ("Broadleaf trees", "tree")), ("D", ("Shrubs or small trees", "tree")), ("C", ("Conifers and ginkgo", "tree")), ("P", ("Palms", "tree")),
    ("Y", ("Cycads", "tree")), ("S", ("Shrubs", "shrub")), ("U", ("Subshrubs", "shrub")), ("V", ("Climbers and scramblers", "climber")),
    ("G", ("Grasses, sedges and rushes", "grass")), ("B", ("Bamboos", "grass")), ("A", ("Annual herbs", "herb")), ("N", ("Perennial and biennial herbs", "herb")),
    ("O", ("Bulbs, tubers and rhizomes", "herb")), ("K", ("Cacti and succulents", "succulent")), ("E", ("Epiphytes (live on other plants)", "epiphyte")),
    ("W", ("Water and marsh plants", "water")), ("R", ("Parasites and fungus-fed plants", "parasite")), ("F", ("Ferns, horsetails and clubmosses", "fern")),
    ("M", ("Mosses", "moss")), ("L", ("Liverworts", "moss")), ("H", ("Hornworts", "moss")), ("X", ("Form not recorded", "unknown"))])
CLIM = collections.OrderedDict([("w", "wet tropical"), ("s", "seasonally dry tropical"), ("m", "montane tropical"), ("b", "subtropical"), ("t", "temperate"), ("d", "desert or dry shrubland"), ("a", "subalpine or subarctic")])
CLIM_OF = {v: k for k, v in CLIM.items()}; CLIM_OF["subtropical or tropical"] = "b"
CONT = {"1": "Europe", "2": "Africa", "3": "Asia-Temperate", "4": "Asia-Tropical", "5": "Australasia", "6": "Pacific", "7": "Northern America", "8": "Southern America", "9": "Antarctic"}
GRASSY = {"Poaceae", "Cyperaceae", "Juncaceae", "Restionaceae", "Typhaceae"}


def category(cls, family, form):
    """One category from the plant's class, family and Kew's life-form words; '' when nothing is recorded."""
    f = (form or "").lower()
    if cls in ("Polypodiopsida", "Lycopodiopsida"): return "F"
    if cls == "Cycadopsida": return "Y"
    if cls in ("Pinopsida", "Ginkgoopsida"): return "C"
    if family == "Arecaceae": return "P"
    if "bamboo" in f: return "B"
    if family in GRASSY: return "G"
    if family == "Cactaceae": return "K"
    if not f: return ""
    if "holoparasit" in f or "holomycotroph" in f: return "R"
    if "epiphyt" in f and not re.match(r"(sub)?shrub|tree|perennial|annual|climb|lian|litho", f): return "E"
    if "succulent" in f and "semisucculent" not in f: return "K"
    if re.search(r"\bhydro|\bhelophyt|hydrogeophyte", f): return "W"
    if re.search(r"climb|liana|scrambl", f): return "V"
    first = re.split(r",| or ", f)[0]
    if re.search(r"\btree\b", f): return "T" if "tree" in first and "shrub" not in f else "D"
    if "subshrub" in first or "chamaephyte" in first: return "U"
    if "shrub" in first: return "S"
    if "epiphyt" in f: return "E"
    if "geophyte" in first or "tuber" in first: return "O"
    if "annual" in first: return "A"
    if re.search(r"perennial|biennial|lithophyt|herb|monocarpic", first): return "N"
    return ""


norm = lambda s: re.sub(r"\s+", " ", re.sub(r"[×✕]|\bx\b", " ", str(s or "").lower())).strip()
binom = lambda s: " ".join(norm(s).split()[:2])


def main():
    db, gb, catf = sys.argv[1:4]
    c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    fam = json.load(open(f"{gb}/families.json")); bryo = json.load(open(f"{gb}/bryo.json")); models = json.load(open(catf))
    cont = collections.defaultdict(set)
    for n, k in c.execute("select name_id, continent_code from area_distribution where introduced=0 and extinct=0 group by 1,2"): cont[n].add(str(k))
    common = {}
    for k, name, vern in c.execute("select x.kew_id, p.scientific_name_canonical, p.common_name from crosswalk x join plants p on p.usda_symbol=x.symbol where p.common_name<>'' and p.rank='Species'") if has(c, "crosswalk", "kew_id") else []: common.setdefault(k, vern)
    rows = []  # id, name, authors, family, form, climate, continents, common, category, inferred
    for i, name, au, f, form, cl in c.execute("select id,name,authors,family,lifeform,climate from wcvp where status='Accepted' and rank='Species' order by name"):
        rows.append([i, name, au or "", f, form or "", CLIM_OF.get(cl or "", ""), "".join(sorted(cont.get(i, ()))), common.get(i, ""), category(fam[f][1], f, form), 0])
    # forms nobody recorded, from close relatives: at least four fifths of the genus (or else the family) must agree
    for key in (lambda r: r[1].split()[0] if r[1][0] != "×" else r[1].split()[1], lambda r: r[3]):
        tally = collections.defaultdict(collections.Counter)
        for r in rows:
            if r[8] and not r[9]: tally[key(r)][r[8]] += 1
        for r in rows:
            if not r[8] and tally[key(r)]:
                (top, n), total = tally[key(r)].most_common(1)[0], sum(tally[key(r)].values())
                if total >= 3 and n / total >= 0.8: r[8], r[9] = top, 1
                elif total >= 3:  # split between, say, annual and perennial herbs: the kind may still be clear
                    kinds = collections.Counter()
                    for code, k in tally[key(r)].items(): kinds[CAT[code][1]] += k
                    kind, k = kinds.most_common(1)[0]
                    if k / total >= 0.8: r[8], r[9] = next(code for code, _ in tally[key(r)].most_common() if CAT[code][1] == kind), 1
    for r in rows: r[8] = r[8] or "X"
    order = {f: (v[1], v[2]) for f, v in fam.items()}
    for phylum, code in (("Bryophyta", "M"), ("Marchantiophyta", "L"), ("Anthocerotophyta", "H")):
        for key, name, au, cls, od, f, genus, extinct in bryo[phylum]:
            if not name or extinct: continue
            rows.append([f"gbif:{key}", name, au, f or "Unplaced", "", "", "", "", code, 0]); order.setdefault(f or "Unplaced", (cls or "", od or ""))

    # ---- 3D models: each catalog plant tied to the accepted name, whatever name the catalog uses
    byname = {}
    for r in rows: byname.setdefault(binom(r[1]), r)
    syn = {}
    want = {binom(m["botanical"]) for m in models if m["botanical"]}
    ids = {r[0]: r for r in rows if isinstance(r[0], int)}
    for n, a in c.execute("select name,accepted_id from wcvp where status<>'Accepted' and rank='Species' and accepted_id is not null"):
        b = binom(n)
        if b in want and a in ids: syn.setdefault(b, ids[a])
    genera = {norm(r[1]).split()[0]: r[3] for r in rows}
    exact, bygenus, byfam = {}, collections.defaultdict(list), collections.defaultdict(list)
    for m in models:
        b = binom(m["botanical"]); full = len(b.split()) == 2 and not re.search(r"\b(spp?|hybrid)\b\.?", b)
        r = (byname.get(b) or syn.get(b)) if full else None
        m.update(accepted=r[1] if r else "", plant_id=r[0] if r else None, family=(r[3] if r else genera.get(b.split()[0] if b else "", "")), category=r[8] if r else "", match="species" if r else "genus" if b and b.split()[0] in genera else "none")
        if r: exact.setdefault(r[0], []).append(m["id"]); g = norm(r[1]).split()[0]
        else: g = b.split()[0] if b else ""
        if g in genera: bygenus[g].append(m["id"]); byfam[genera[g]].append(m)
    big = lambda code: CAT[code][1] if code in CAT else ""
    famkind = {f: {big(m["category"]): m["id"] for m in reversed(ms) if m["category"]} for f, ms in byfam.items()}
    def model(r):
        if r[0] in exact: return "species", exact[r[0]][0]
        g = norm(r[1]).split()[0]
        if g in bygenus: return "genus", bygenus[g][0]
        k = famkind.get(r[3], {}).get(big(r[8]))
        return ("family", k) if k is not None else ("none", None)

    # ---- write
    OUT.mkdir(parents=True, exist_ok=True); (OUT / "family").mkdir(exist_ok=True)
    dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    def binfile(p, v): p.write_bytes(gzip.compress(dump(v).encode(), 9, mtime=0))
    fams = collections.defaultdict(list); counts = collections.Counter(); inferred = collections.Counter(); has3d = collections.Counter(); bycat = collections.defaultdict(collections.Counter); climc = collections.Counter()
    for r in rows:
        how, mid = model(r); fams[r[3]].append([r[0], r[1], r[2], r[7], r[8], r[9], r[4], r[5], r[6], how, mid]); r.append(how)
        counts[r[8]] += 1; inferred[r[8]] += r[9]; has3d[how] += 1; bycat[r[8]][how] += 1; climc[r[5] or "-"] += 1
    keep = set()
    for f, v in fams.items(): binfile(OUT / "family" / f"{f}.bin", v); keep.add(f + ".bin")
    for p in (OUT / "family").glob("*.bin"):
        if p.name not in keep: p.unlink()
    tree = {}
    for f in sorted(fams):
        cls, od = order.get(f, ("", "")); v = fams[f]
        tree.setdefault(cls or "Unplaced", {}).setdefault(od or "Unplaced", {})[f] = {"species": len(v), "genera": len({x[1].split()[0] for x in v}), "models": sum(x[9] == "species" for x in v)}
    # the model queue: plants people grow and measure first, then the genus that would cover the most species
    traits = {}
    cols = ["height_mature_ft", "leaf_retention", "foliage_color", "foliage_texture", "flower_color", "fruit_color", "shape_and_orientation", "growth_form", "growth_rate", "bloom_period"]
    for t in c.execute(f"select p.scientific_name_canonical,{','.join('c.'+x for x in cols)} from plant_characteristics c join plants p on p.id=c.plant_id"): traits.setdefault(binom(t[0]), {k: v for k, v in zip(cols, t[1:]) if v not in (None, "")})
    left = collections.Counter(norm(r[1]).split()[0] for r in rows if r[10] in ("family", "none"))
    queue, seen = [], set()
    for r in rows:
        if r[10] != "species" and binom(r[1]) in traits: queue.append({"id": r[0], "name": r[1], "common": r[7], "family": r[3], "category": r[8], "now": r[10], "why": "growing details known", "traits": traits[binom(r[1])]})
    rank = {"none": 0, "family": 1, "genus": 2}; queue.sort(key=lambda q: (rank[q["now"]], q["name"]))
    first = {}
    for r in rows:
        g = norm(r[1]).split()[0]
        if g in left: first.setdefault(g, r)
    for g, n in left.most_common():
        r = first[g]; queue.append({"genus": r[1].split()[0] if r[1][0] != "×" else r[1], "family": r[3], "category": r[8], "now": r[10], "why": "covers a whole genus", "species": n})
    binfile(OUT / "needs-model.bin", queue)
    (OUT / "models.json").write_text(json.dumps({"source": "ProcThreeTree " + str(models[0].get("version", "")), "license": "MIT", "url": models[0].get("url", ""), "count": len(models), "species": len(exact),
        "fields": {"id": "catalog number", "name": "model name", "botanical": "name used by the catalog", "accepted": "name accepted today", "plant_id": "species number in this index", "match": "species: tied to one species; genus: a garden hybrid or unnamed kind; none: no such genus in the index"},
        "models": [{k: v for k, v in m.items() if k not in ("version", "url")} for m in models]}, ensure_ascii=False, indent=0) + "\n")
    index = {"title": "All land plants, by category", "species": len(rows), "genera": len({norm(r[1]).split()[0] for r in rows}), "families": len(fams),
        "scope": "Every species accepted by Kew's World Checklist of Vascular Plants v16, and the mosses, liverworts and hornworts accepted in the GBIF Backbone Taxonomy (2023). Algae, seaweeds, fungi and lichens are not land plants and are left out. Garden varieties are not separate species.",
        "columns": ["id", "name", "authors", "common", "category", "category_inferred", "lifeform", "climate", "native_continents", "model", "model_id"],
        "categories": [{"code": k, "label": v[0], "kind": v[1], "species": counts[k], "inferred": inferred[k], "models": dict(bycat[k])} for k, v in CAT.items()],
        "climates": [{"code": k, "label": v, "species": climc[k]} for k, v in CLIM.items()] + [{"code": "", "label": "not recorded", "species": climc["-"]}],
        "continents": CONT, "models": {"species": has3d["species"], "genus": has3d["genus"], "family": has3d["family"], "none": has3d["none"], "catalog": len(models)},
        "model_words": {"species": "has its own 3D model", "genus": "stands in: a close relative in the same genus", "family": "stands in: a plant of the same kind in the same family", "none": "no model yet"},
        "files": {"family": "family/{family}.bin, gzipped JSON rows", "models": "models.json", "needs_model": "needs-model.bin"}, "taxonomy": tree}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps({k: index[k] for k in ("species", "genera", "families", "models")})); print({v[0]: (counts[k], inferred[k]) for k, v in CAT.items()}); print("queue", len(queue), "unmatched models", [m["botanical"] for m in models if m["match"] == "none"][:60], collections.Counter(m["match"] for m in models))
    homestead(rows, index, models, dump, binfile, Path(sys.argv[4]) if len(sys.argv) > 4 else None)
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n")


def has(c, table, col): return col in [r[1] for r in c.execute(f"pragma table_info({table})")]


def homestead(rows, index, models, dump, binfile, path):
    """The same list for Homestead, packed: one line a genus, 'Genus<TAB>family<TAB>epithet+category+climate,...'"""
    fams = sorted({r[3] for r in rows}); fi = {f: i for i, f in enumerate(fams)}; lines, cur, last = [], None, None
    names = []
    for r in sorted(rows, key=lambda r: (r[1], str(r[0]))):
        w = r[1].split(" "); g = " ".join(w[:2]) if w[0] == "×" else w[0]; e = r[1][len(g) + 1:]
        if (g, r[3]) != last: cur = []; lines.append([g, fi[r[3]], cur]); last = (g, r[3])
        cur.append(e + "|" + (r[8].lower() if r[9] else r[8]) + (r[5] or "-"))
        if r[7]: names.append(f"{r[1]}\t{r[7]}")
    text = "\n".join(f"{g}\t{f}\t{','.join(e)}" for g, f, e in lines)
    english = "\n".join(names); index["edition"] = hashlib.sha256((text + english + json.dumps([m["id"] for m in models])).encode()).hexdigest()[:12]
    pack = lambda s: base64.b64encode(gzip.compress(s.encode(), 9, mtime=0)).decode()
    head = {"edition": index["edition"], "species": index["species"], "genera": index["genera"], "families": fams, "categories": {k: [v[0], v[1]] for k, v in CAT.items()}, "climates": CLIM, "counts": {x["code"]: x["species"] for x in index["categories"]}, "models": index["models"]}
    links = [[m["id"], m["accepted"] or m["botanical"], m["family"], m["category"], m["match"]] for m in models]
    index["files"]["list"] = "list.bin, every species in one compact file, for apps that work offline"
    binfile(OUT / "list.bin", dict(head, modelLinks=links, text=text, english=english))
    if not path: return
    js = ("/* Generated by tools/world/build.py in the Harvest data repository. Do not edit.\n * Every accepted land plant species: Royal Botanic Gardens, Kew, World Checklist of Vascular Plants v16 (CC BY 3.0); mosses, liverworts and\n * hornworts: GBIF Backbone Taxonomy (CC BY 4.0); English names: USDA PLANTS (CC0). Categories worked out by Harvest. */\n"
          "(function (root) { (root.NB = root.NB || {}).worldData = " + json.dumps(head, ensure_ascii=False, separators=(",", ":"))[:-1] + ',"modelLinks":' + json.dumps(links, ensure_ascii=False, separators=(",", ":")) + ',"list":"' + pack(text) + '","names":"' + pack(english) + '"}; })(typeof window !== \'undefined\' ? window : globalThis);\n')
    path.write_text(js, encoding="utf-8"); print(path, f"{len(js.encode())/1e6:.2f} MB; {len(names)} English names")


if __name__ == "__main__": main()
