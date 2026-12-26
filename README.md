# Harvest Data

A free public plant and food reference from ALTARED. [Browse Harvest Data](https://altared-llc.github.io/harvest-data/) · [Sources and license details](v1/sources.json) · [Coverage](v1/stats.json) · [Database releases](https://github.com/ALTARED-LLC/harvest-data/releases)

The December 2026 archive includes 365,813 species accepted by Kew worldwide and 2,501,631 distribution records for 27,678 US regional taxa. Those counts have different scopes. The US subset includes infraspecific records. Detailed growth traits are available for 2,011 regional taxa. Connecticut has no county plant records in this snapshot.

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
