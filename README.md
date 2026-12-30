# Harvest Data

A free public plant and food reference from ALTARED. [Browse Harvest Data](https://altared-llc.github.io/harvest-data/) · [Sources and license details](v1/sources.json) · [Coverage](v1/stats.json) · [Database releases](https://github.com/ALTARED-LLC/harvest-data/releases)

The December 2026 archive includes 365,813 species accepted by Kew worldwide and 2,501,631 distribution records for 27,678 US regional taxa. Those counts have different scopes. The US subset includes infraspecific records. Detailed growth traits are available for 2,011 regional taxa. Connecticut has no county plant records in this snapshot.

## Every land plant, by category

[v1/world/index.json](v1/world/index.json) sorts 386,137 accepted species into 21 categories: trees, conifers, palms, shrubs, climbers, grasses, bamboos, herbs, bulbs, succulents, epiphytes, water plants, ferns, mosses and more, with the 690 families arranged by class and order. Vascular plants follow Kew's checklist. Mosses, liverworts and hornworts come from the GBIF Backbone. Where Kew records no form for a species, the category is taken from its relatives and marked as inferred. 30,054 species still have none.

- `v1/world/family/<Family>.bin`: each species with its English name, category, home climate, continents and 3D model.
- `v1/world/models.json`: the 2,058 plants of [ProcThreeTree](https://github.com/samg-coder/ProcThreeTree) (MIT), labeled with accepted name, family, category, size, looks, regions and habitats.
- `v1/world/needs-model.bin`: the queue of plants without a 3D model, most useful first.
- `v1/world/list.bin`: the whole list in one 2.4 MB file for apps that work offline. ALTARED Homestead reads it.

2,033 species have their own 3D model. 312,045 can be drawn as a relative in the same genus or family. 72,059 have neither. Rebuild with [tools/world/build.py](tools/world/build.py).

## Local climate and strict Ohio search

[179 standalone purple matches](v1/fine/strict.csv) · [References](v1/fine/ohio.json) · [Identification scores](v1/fine/benchmark.json) · [Matched photo files and hashes](v1/fine/replay.json)

[Local climate](https://harvest.altared.org/field-guide#local) uses NASA NEX-DCP30-CMIP6, ACCESS-CM2, with 6,627 three-variable plant screens. See [tile layout and hashes](v1/fine/grid.json) and [source files](v1/fine/sources.json). Downscaled CMIP6 projections over CONUS at 30-arcsecond horizontal resolution was accessed on December 26, 2026 from https://registry.opendata.aws/nasa-nex-dcp30-cmip6.

[Download](https://github.com/ALTARED-LLC/harvest-data/releases/tag/v2026.12.26-1) harvest-fine.sqlite.gz for the supplementary evidence, models and metadata. The raster tiles are in harvest-grid.zip. Keep the four prior databases. Run ohio-fine.sql from the folder containing harvest.sqlite with the four supplements uncompressed in field/.

## Sources and attribution

- Board of Trustees of the Royal Botanic Gardens, Kew. [World Checklist of Vascular Plants v16](https://kew.iro.bl.uk/entities/product/998399a0-4b87-4a93-8303-6abc8a2de281), June 2026. Adapted into linked records and search indexes by ALTARED. Licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Preserve credit, license and changes.
- USDA, NRCS. 2026. [The PLANTS Database](https://plants.sc.egov.usda.gov/). National Plant Data Team, Greensboro, NC USA. Checklist via [GBIF](https://www.gbif.org/dataset/705922f7-5ba5-49ab-a75d-722e3090e690). Regional observations, USDA hardiness and county soil summaries via [Rootfast data-v2026.05](https://github.com/cjscrofani/rootfast/releases/tag/data-v2026.05), CC0 data. Linked references and photos retain their own rights.
- USDA Agricultural Research Service. [FoodData Central](https://fdc.nal.usda.gov/download-datasets/), Foundation Foods (October 2026) and SR Legacy (April 2018), public domain. Food descriptions refer to specific preparations. Original nutrient amounts use a 100 g basis. Missing values are unknown.
- Harvest by ALTARED. Public page labels, slugs and editorial links. No credentials or personal journals are included.

Source identifiers are scoped to the release. Botanical cross-references are candidates. Entries marked provisional require additional review. Native and introduced records are distinct from invasive listings. Absence of a record cannot establish absence of a plant. This reference is unsuitable for deciding edibility, clinical treatment, or regulatory compliance. Confirm any identification with qualified local expertise.

The JSON metadata under v1 is directly readable. Binary lookup files are compressed JSON for the field guide. For large analyses please download the full SQLite release once. No API key or payment is required. Hosting capacity limits may apply.

## Field 1

[US field guide](https://altared-llc.github.io/harvest-data/field.html) · [API guide](https://altared-llc.github.io/harvest-data/api.html) · [Methods and licenses](https://altared-llc.github.io/harvest-data/methods.html)

The supplementary SQLite file covers checklist records, flowering observations, credited photo links and conditional climate projections. Use the original core database alongside it. Only join matching concepts. The us- prefix distinguishes conflicting checklist symbols. The browser classifier processes photos locally and is not a verified species determination.

Flowering data adapted from Park et al. (2023), [Herbarium-Derived Phenological Data in North America](https://doi.org/10.5281/zenodo.8323155), CC BY 4.0. Climate tables and derived environmental percentiles adapted from World Bank CCKP, WCRP and participating CMIP6 modeling groups, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit iNaturalist photographers separately per record. Model and runtime notices are in vision/NOTICE.txt. See methods.html for full attribution, processing and limitations.

## Season 3

[Free API](https://altared-llc.github.io/harvest-data/api.html) · [Guide](https://harvest.altared.org/field-guide) · [Downloads](https://github.com/ALTARED-LLC/harvest-data/releases/tag/v2026.12.26-1)

The latest supplement includes 314,196 distinct credited image links across 12,980 profiles, botanical traits, additional Ohio evidence and 34-input county climate screens. Its gallery replaces the Atlas 2 gallery. Keep the core, field and atlas databases for prior evidence. See [methods and attribution](https://altared-llc.github.io/harvest-data/methods.html).

Additional traits adapted from Araujo, Hartley and Brummit, Natural History Museum (CC BY), and NC State Extension color facts. See the GBIF voucher manifest, individual photo credits and World Bank CCKP CMIP6 credits. Climate derivatives are CC BY-SA 4.0. Pl@ntNet mobile model under Apache 2.0, ONNX Runtime under MIT.

## Atlas 2

[US species records](https://harvest.altared.org/field-guide#us) · [County outlook](https://harvest.altared.org/field-guide#outlook) · [Methods and limitations](https://altared-llc.github.io/harvest-data/methods.html)

The national index contains 45,829 accepted GBIF species keys with US observations or specimens. Of 39,540 vascular plant species, 31,717 have multiple records. The USDA checklist, county profiles and GBIF results overlap. Do not add their totals. An observation alone cannot establish native status.

The new supplement adds color evidence across 9,528 plant names and 1,319,265 iNaturalist flowering observations. The two bloom collections together cover 17,027 names. Gallery entries include 15,301 credited images across 8,566 profiles. A separate index provides 213,445 additional photo references, subject to the rights and availability of the originals.

The free API supports us, field, regional, climate and outlook queries. No account or API key is required. The county outlook covers 1,580,915 recorded taxon and county pairs. Geographic testing compares known occurrences with background climates. No survival outcome was measured.

### Download and reproduce

Keep harvest.sqlite in the parent directory and the two supplements harvest-field.sqlite and harvest-atlas.sqlite inside a folder named field. Decompress the three .gz files first. Run `sqlite3 -readonly harvest.sqlite < field/ohio-atlas.sql` from the parent directory. The original USDA and specimen subset remains available with `evidence=original`.

Atlas tables include us, color, community, gallery, photo_links, analog, outlook and metadata. The gallery replaces the original photo list. Community months supplement the original specimen series. Metadata contains rights, feature order, scaling values and the outlook bit definitions.

### Credits

US totals derived from GBIF.org and [GBIF Secretariat, Backbone Taxonomy](https://www.gbif.org/dataset/d7dddbf4-2cf0-4f39-9b2a-bb099caae36c). Flowering observations and machine color assignments from [McKenzie et al.](https://zenodo.org/records/14885028), Patrick McKenzie ([MIT license](https://altared-llc.github.io/harvest-data/color-LICENSE.txt)), iNaturalist contributors and Census boundaries. Media licenses remain individual. Climate tables, model parameters and outlooks adapted from World Bank CCKP, WCRP, CMIP6 modeling groups and ESGF under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See the [source manifest](https://altared-llc.github.io/harvest-data/v1/sources.json) for full attribution.
