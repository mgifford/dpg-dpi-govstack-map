# Digital Public Infrastructure Ecosystem Atlas

A production-quality, continuously updated, globally searchable and mappable registry of Digital Public Infrastructure (DPI), Digital Public Goods (DPG), open health software, GovTech projects, and open standards initiatives.

The Atlas is a public-interest research platform designed for **researchers, governments, NGOs, standards bodies, funders, implementers, procurement teams, and ecosystem builders** to discover, map, and understand the global open source digital infrastructure ecosystem.

---

## Vision

The Digital Public Infrastructure Ecosystem Atlas aims to create a single source of truth for the rapidly fragmented landscape of public-interest technology. It:

- **Automatically ingests and continuously updates** project data from DPG Registry, GovStack, the Open Health Stack Software Foundation, MOSIP, Mojaloop, DHIS2, and 30+ other key ecosystems
- **Maps geographic deployments, relationships, and dependencies** to understand how public digital infrastructure is interconnected globally
- **Tracks community health, sustainability, and maturity** using sophisticated metrics (not just GitHub stars)
- **Enables discovery** through full-text search, faceted filtering, relationship graphs, and accessible interactive maps
- **Prioritizes accessibility (WCAG 2.2 AA+)**, sustainability, and performance\*\* as core requirements, not afterthoughts
- **Supports long-term stewardship** through open governance, transparent data, and clean architecture

---

## Key Features

### 🗺️ Intelligent Mapping & Visualization

- **Interactive geographic map** of project deployments, organization headquarters, and standards participation
- **Relationship graph visualization** showing how projects, organizations, and standards interconnect
- **Heatmaps** of deployment density, community activity, and ecosystem maturity
- **List view alternative** to map for keyboard navigation and screen reader support
- **Clustering and filtering** with zero-JavaScript fallbacks

### 🔍 Powerful Search & Discovery

- **Full-text search** across project metadata, descriptions, documentation
- **Faceted filtering** by country, region, project type, DPI domain, governance model, license, maturity, accessibility score, sustainability score, and more
- **Relationship discovery** (e.g., "projects integrated with Mojaloop," "standards aligned with W3C")
- **"Similar projects"** and **"related organizations"** recommendations
- **Ecosystem navigation** (e.g., "all GovStack projects," "all OpenSDGs initiatives")
- **Accessibility-first search workflows** that don't require pointer interaction

### 📊 Community Health Analytics

Community Health is presented as separate, evidence-labelled dimensions, not one popularity score:

- **Activity** — commits, contributors and releases in the last 12 months, last push date and the measurement window
- **Responsiveness** — open/closed issues, closure rate with sample size, median first response time, issue age and bot handling
- **Contributor health** — total and active contributors, concentration, diversity and new/returning contributors
- **Sustainability** — steward, funding, maintainer capacity, release cadence, advisories, dependency freshness and OpenSSF Scorecard where available
- **Governance** — licence evidence, code of conduct, security policy, decision process, roadmap and stewardship
- **Documentation** — user, administrator and API documentation, onboarding and evidence quality
- **Accessibility** — an assessment state (`not-assessed`, `self-declared`, `third-party-audited`, `tested`), never a repository-file check

Every signal carries a state, source, retrieval date, method, confidence, sample information and
limitations. Missing values are not zero, stale snapshots show their date, and conflicting values are
shown as conflicting. Deployment breadth and DPG status are shown as adoption context, not health.
This is not a ranking of projects and does not claim clinical suitability, security or accessibility
from repository activity alone.

See [Community Health provenance](docs/COMMUNITY_HEALTH_PROVENANCE_SPEC.md).

### 📋 Rich Data Model

The Atlas tracks:

- **Projects**: name, description, category, repository URLs, licenses, governance model, funding, standards alignment, deployment countries, maturity level, community health
- **Organizations**: name, type, website, country, partnerships, funding, governance role
- **People**: name, role, organization, public profiles, project affiliations, conference connections, standards groups
- **Deployments**: country, government, ministry, implementation partner, deployment status
- **Repositories**: platform, stats (stars, forks, contributors), commit frequency, bus factor, governance files, security policies
- **Relationships**: "funded_by", "integrates_with", "implements", "aligned_with", "governed_by", "maintained_by", "deployed_in", "used_by", "sponsored_by", "participates_in"

### ♿ Accessibility-First Design

**WCAG 2.2 AA compliant minimum** (AAA where feasible):

- Fully keyboard operable
- All map functionality exposed in non-map views
- Synchronized list + map interface
- Accessible popups and modals with semantic HTML
- Support for reduced motion, high contrast, dark mode
- Screen reader compatible with proper ARIA
- Touch and mobile accessible
- 400% zoom support
- No hover-only interactions
- Text alternatives for all visualizations
- Downloadable structured data for analysis

### 🌱 Sustainability & Performance

- **Lighthouse 90+ scores**
- **Minimal JavaScript** — prefer static generation
- **Aggressive caching** of API responses
- **Offline viewing** for downloaded datasets
- **Low-bandwidth support**
- **Green hosting** compatible
- **Estimated page weight** measurement and reporting
- **Sustainable web design practices** throughout

### 🔄 Automatic Monthly Updates

GitHub Actions workflow:

1. Fetches latest DPG Registry data
2. Fetches GovStack repository metadata
   - Scans the Open Health Stack Foundation's list of tools and flags its software `OHS`, and its AI Commons code `AIC` ([docs/OHS_INTAKE.md](docs/OHS_INTAKE.md))
3. Fetches GitHub health metrics for all projects
4. Calculates community health scores
5. Enriches data with Wikidata, OpenAlex, ORCID, OpenSSF
6. Rebuilds static datasets and search indexes
7. Regenerates map layers and relationship graphs
8. Commits and deploys automatically

### 📡 Public API

Expose project data via:

- **JSON API** endpoints for projects, organizations, deployments
- **GeoJSON** for geographic data
- **CSV export** for analysis
- **Graph endpoints** for relationship data
- Comprehensive API documentation

### 🔒 Privacy & Security

- Content Security Policy (CSP) headers
- Dependency and secret scanning
- Secure CI/CD pipeline
- API rate limiting
- Privacy-preserving analytics (no invasive tracking)
- Optional encrypted personal relationship layer (local storage only)

---

## Data Sources

The Atlas ingests from:

- **Digital Public Goods Registry** (https://www.digitalpublicgoods.net/registry)
- **GovStack** (https://govstack.global/)
- **Open Health Stack Software Foundation** (https://ohs.foundation/projects and github.com/ohs-foundation): flags `OHS` and `AIC`
- **GitHub APIs** (repository metadata, community health)
- **MOSIP, Mojaloop, DHIS2, OpenMRS, CKAN, DKAN, Drupal, OpenSPP, OpenG2P, X-Road, OpenCRVS, Mifos, Ushahidi, Open Referral, Open311, OpenFisca, GNU Health, ODK, KoboToolbox, FOLIO, Wagtail, Decidim, Matrix, Mastodon, ActivityPub ecosystem**
- **W3C standards projects**
- **Open government platforms** (GovUK, GovZero, etc.)
- **Open procurement, civic participation, and interoperability systems**

Data enrichment via:

- Wikidata
- OpenAlex
- ORCID
- OpenSSF
- Libraries.io
- Ecosyste.ms
- OpenCollective
- Public package registries

## GovStack Intake Workflow

GovStack software is currently handled as a curated intake workflow rather than a fully automated importer. The working method, evidence standards, and update steps are documented in [docs/GOVSTACK_INTAKE.md](docs/GOVSTACK_INTAKE.md).

Use that workflow when:

- reviewing new software from the GovStack marketplace
- deciding whether a listing should be tracked as open-source, mixed, or proprietary
- adding GovStack building-block mappings and procurement notes
- regenerating the published Atlas dataset after a GovStack curation pass

## DPG Intake Workflow

Digital Public Goods intake is partly automated through the live registry importer and partly documented as a curation workflow. The working method, source hierarchy, and open-source filtering rules are documented in [docs/DPG_INTAKE.md](docs/DPG_INTAKE.md).

Use that workflow when:

- reviewing projects imported from the Digital Public Goods Registry or Digital Public Goods Alliance ecosystem
- deciding whether a project should remain in the Atlas when source or license evidence is weak
- adding ecosystem-specific DPI software that is not already captured by the live DPG registry
- keeping the Atlas biased toward open-source DPI software rather than proprietary marketplace listings

## DPI Intake Workflow

There is no single authoritative global list of all DPI software that the Atlas can safely ingest as open-source. Instead, DPI intake should use a layered approach across trusted ecosystem lists and public source evidence. The workflow is documented in [docs/DPI_INTAKE.md](docs/DPI_INTAKE.md).

Use that workflow when:

- bringing DPI software into the Atlas from multiple ecosystem-specific sources
- deciding whether a project belongs in the broader DPI layer even if it is not in the DPG registry
- filtering out proprietary or weakly evidenced tools
- deciding whether a new ecosystem source deserves a dedicated importer or should stay curated manually

## OpenHIE Intake Workflow

OpenHIE-aligned software should be handled through a focused ecosystem workflow because the community is meaningful to the Atlas but does not expose one canonical software API like the DPG registry. The workflow is documented in [docs/OPENHIE_INTAKE.md](docs/OPENHIE_INTAKE.md).

Use that workflow when:

- adding or reviewing OpenHIE-aligned digital health projects
- connecting health systems to the OpenHIE framework node and related standards
- distinguishing OpenHIE ecosystem alignment from more specific standards communities such as openEHR
- keeping the health interoperability layer biased toward verifiable open-source tools

---

## Tech Stack

**Frontend:**

- **Astro** for static site generation
- **TypeScript** for type safety
- **Tailwind CSS** for styling
- **Accessible HTML** with semantic structure

**Backend & Automation:**

- **Node.js** ingestion scripts
- **GitHub Actions** for monthly CI/CD
- **SQLite** for lightweight data processing (optional PostgreSQL + PostGIS for advanced deployments)

**Visualization:**

- **MapLibre GL JS** for accessible maps
- **Leaflet** as fallback
- **D3.js** for ecosystem graphs
- **Observable Plot** for data-dense visualizations
- **Cytoscape.js** for relationship graphs

**Search:**

- **Lunr.js** for static full-text search (no backend required)
- **Typesense** optional for advanced deployments

**Deployment:**

- **GitHub Pages** or **Cloudflare Pages**
- Automatic via GitHub Actions

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn
- Git

### Installation

```bash
git clone https://github.com/mgifford/dpg-dpi-govstack-map.git
cd dpg-dpi-govstack-map
npm install
```

### Development

```bash
# Start dev server (with hot reload)
npm run dev

# Open http://localhost:4321/dpg-dpi-govstack-map/
```

### Spec-Kitty-Driven Development

This repository is moving to Spec-Kitty-driven, spec-first development for non-trivial changes.

- Docs: https://docs.spec-kitty.ai/
- Install guide: https://docs.spec-kitty.ai/how-to/install-spec-kitty.html
- Method overview: https://docs.spec-kitty.ai/explanation/spec-driven-development.html
- Repository workflow: [docs/SPEC_KITTY.md](docs/SPEC_KITTY.md)
- Spec, implemented: the Community Health label on project pages, shared with Open Care Commons ([docs/COMMUNITY_HEALTH_LABEL_SPEC.md](docs/COMMUNITY_HEALTH_LABEL_SPEC.md))

Recommended setup:

```bash
pipx install spec-kitty-cli
pipx ensurepath
spec-kitty --version
spec-kitty init . --ai copilot
```

Default workflow for substantial changes:

1. Write the spec first.
2. Generate the plan from the approved spec.
3. Break the plan into work packages.
4. Implement against the approved tasks.
5. Review against the original acceptance criteria before merge.

For this repo, use spec-first work by default for schema changes, ingestion or enrichment updates, accessibility fixes spanning multiple pages, new data intake workflows, and CI or deployment changes.

### Build

```bash
# Build static site
npm run build

# Preview production build
npm run preview
```

### Generate Datasets

```bash
# Run the full monthly pipeline: ingest → enrich → generate → search index
npm run ingest

# Refresh Community Health signals only
npm run health:enrich

# Rebuild the search index from the current dataset
npx tsx scripts/generate-search-index.ts

# Validate all data against the schema
npm run validate:data
```

### Monthly Update (Manual)

```bash
npm run ingest
```

This runs ingest → enrich → generate → search index. Run `npm run validate:data` and
`npm run build` afterwards; the build also runs `graph:generate` and `audit:graph-parity`.

---

## Project Structure

```
.
├── src/
│   ├── lib/
│   │   ├── schema.ts          # Zod schemas for all entity types
│   │   ├── filters.ts         # Faceted filtering logic
│   │   └── filters.test.ts
│   ├── components/            # Astro components
│   │   ├── AtlasMap.astro     # Main interactive map
│   │   ├── FilterPanel.astro  # Faceted filter UI
│   │   ├── ProjectCard.astro  # Project card component
│   │   └── ProjectGraph.astro # Relationship graph
│   ├── layouts/
│   │   └── Base.astro         # Main layout (WCAG compliant)
│   ├── pages/                 # Astro pages
│   │   ├── index.astro        # Home
│   │   ├── map.astro          # Map explorer
│   │   ├── graph.astro        # Relationship graph explorer
│   │   ├── about.astro        # About page
│   │   ├── accessibility.astro # Accessibility statement
│   │   ├── api/               # API routes
│   │   │   └── index.astro    # API documentation
│   │   └── projects/
│   │       ├── index.astro    # Projects list
│   │       └── [id].astro     # Project detail page
│   └── styles/
│       └── global.css         # Global styles + accessibility utilities
├── scripts/
│   ├── lib/
│   │   ├── io.ts              # File I/O utilities
│   │   ├── normalize.ts       # Data normalization
│   │   └── score.ts           # Community health scoring
│   ├── ingest-dpg.ts          # Fetch DPG Registry
│   ├── enrich-github.ts       # Fetch GitHub metrics
│   ├── generate-datasets.ts   # Orchestrate data generation
│   ├── generate-search-index.ts # Build search index
│   ├── validate-data.ts       # Validate against schema
│   └── run-monthly-update.ts  # Monthly update orchestrator
├── data/
│   ├── processed/
│   │   └── atlas.json         # Generated dataset
│   └── raw/
│       └── [sources]/         # Raw ingested data
├── docs/
│   ├── ARCHITECTURE.md        # System architecture
│   ├── SCHEMA.md              # Data model documentation
│   ├── API.md                 # API documentation
│   ├── ACCESSIBILITY.md       # Accessibility statement
│   └── audits/                # Session notes, graph phase reports and evidence audits
├── tests/
│   ├── graph.test.ts          # Typed graph builder
│   ├── graph-api.test.ts      # graph-v2 serialization
│   ├── graph-metadata.test.ts # Metadata links and evidence
│   ├── graph-capabilities.test.ts # Taxonomy and capability matrix
│   ├── community-health.test.ts   # Community Health provenance
│   ├── filters.test.ts
│   ├── normalize.test.ts
│   ├── schema.test.ts
│   └── score.test.ts
├── .github/workflows/
│   ├── ci.yml                 # Test on push
│   ├── audits.yml             # Axe, Lighthouse and link checks
│   ├── monthly-update.yml     # Data refresh cron
│   └── deploy.yml             # Deploy to Pages
└── [config files]
```

---

## API

The Atlas exposes static JSON, CSV and GeoJSON files generated at build time under `public/api/`.
There is no runtime query server: filtering and search happen in the browser or in your own code
after downloading a file.

### Endpoints

**Core records**

```
GET /api/atlas.json            # Full canonical dataset
GET /api/projects.json         # Project records and Community Health labels
GET /api/projects.csv          # Flat project export
GET /api/organizations.json    # Organization records
GET /api/relationships.json    # Recorded relationship records
GET /api/deployments.json      # Deployment records
```

**Map and search**

```
GET /api/map.geojson           # Map features
GET /api/search-index.json     # Prebuilt Lunr search index
```

**Graph and capabilities**

```
GET /api/graph.json                  # Legacy untyped graph; no standards
GET /api/graph-v2.json               # Typed graph with standards, isolates and evidence
GET /api/graph-capabilities.json     # Taxonomy, memberships and capability matrix
GET /api/graph-capabilities.csv      # Capability matrix as CSV
```

`/api/graph.json` remains for compatibility. New work should use `/api/graph-v2.json`; it is built
from the same snapshot as the HTML and checked by `npm run audit:graph-parity` during the build.

### Example usage

```javascript
// Download the canonical dataset
const atlas = await fetch("/api/atlas.json").then((response) => response.json());

// Find projects in Kenya from the static project export
const projects = await fetch("/api/projects.json").then((response) => response.json());
const kenyanProjects = projects.projects.filter((project) =>
  project.deployment_countries?.includes("Kenya")
);

// Read the typed graph
const graph = await fetch("/api/graph-v2.json").then((response) => response.json());
console.log(graph.stats, graph.edges, graph.metadata_edges);
```

Browse the generated API index at `/api/` and the full field documentation in
[docs/API.md](docs/API.md).

---

## Contributing

We welcome contributions from researchers, developers, data wranglers, accessibility specialists, and ecosystem builders.

See [CONTRIBUTING.md](CONTRIBUTING.md) for details on:

- How to add new data sources
- How to work spec-first with Spec-Kitty
- How to improve community health metrics
- How to enhance accessibility
- How to optimize performance
- Code style and testing requirements

---

## Governance

This project is maintained as a **open source public good**.

- **Code**: MIT License
- **Data**: CC0 (public domain)
- **Community**: Governed by the maintainers and contributors in transparent decision-making

See [GOVERNANCE.md](docs/GOVERNANCE.md) for details.

---

## Accessibility

This platform is committed to **WCAG 2.2 AA compliance** as a core requirement.

See [ACCESSIBILITY.md](docs/ACCESSIBILITY.md) for:

- Detailed accessibility statement
- Testing procedures
- How to report accessibility issues

---

## Sustainability

The Atlas is designed to minimize environmental impact:

- Static site generation reduces server load
- Aggressive caching and minimal JavaScript
- Carbon-aware hosting-compatible architecture
- Downloadable datasets support offline use
- Green web practices throughout

See [SUSTAINABILITY.md](docs/SUSTAINABILITY.md) for metrics and practices.

---

## Troubleshooting

### "ENOENT: no such file or directory, open 'data/processed/atlas.json'"

Generate datasets first:

```bash
npm run ingest
npm run build
```

### Map not appearing on localhost

Ensure MapLibre GL and Leaflet CSS are loaded. Check browser console for CORS errors.

### Tests failing with validation errors

Regenerate and validate datasets:

```bash
npm run ingest
npm run validate:data
```

---

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — System design and data flow
- [Community Health Provenance](docs/COMMUNITY_HEALTH_PROVENANCE_SPEC.md) — States, coverage, sample rules and the Chamilo audit
- [Community Health Evidence Gaps](docs/audits/community-health-evidence-gaps.md) — What is still not measured, which public sources could fill it, and what each costs
- [Maturity Model Alignment](docs/MATURITY_MODEL.md) — How the Atlas builds on Linaker and Muto's OSS enablement maturity framework for digital government
- [Maturity Models Comparison](docs/maturity-models/README.md) — Survey and comparison of open source maturity schemes (DPGA, CHAOSS, OpenSSF, and more)
- [Schema](docs/SCHEMA.md) — Complete data model reference
- [API](docs/API.md) — API endpoints and examples
- [Contributing](CONTRIBUTING.md) — How to contribute code and data
- [Accessibility](docs/ACCESSIBILITY.md) — Accessibility practices
- [Graph collaboration-discovery notes](docs/audits/session-lessons-2026-12-07.md) — Session lessons, next steps and the Phase 0–4 reports
- [Relationship evidence review](docs/audits/relationship-evidence-review-2026-12-08.md) — Predicate cleanup decisions for the 23 aligned-with records
- [Graph Phase 5 baseline](docs/audits/graph-phase-5-2026-12-08.md) — Deterministic thematic-similarity candidates for review
- [Sustainability](docs/SUSTAINABILITY.md) — Environmental impact
- [Deployment](docs/DEPLOYMENT.md) — How to self-host

---

## Community

- **Issues & Discussions**: [GitHub Issues](https://github.com/mgifford/dpg-dpi-govstack-map/issues)
- **News & Updates**: [GitHub Discussions](https://github.com/mgifford/dpg-dpi-govstack-map/discussions)
- **Want to help?** See [CONTRIBUTING.md](CONTRIBUTING.md)

---

## License

- **Code**: MIT License
- **Data**: CC0 (Public Domain)
- **Documentation**: CC-BY-4.0

---

## Funding & Support

This project is maintained as a public good. We welcome support from:

- Foundations focused on digital infrastructure
- Government digital transformation programs
- Research institutions
- Individual donors

For partnership inquiries, please open a discussion on GitHub.

---

## Acknowledgments

Built with:

- [Astro](https://astro.build)
- [MapLibre GL JS](https://maplibre.org)
- [Zod](https://zod.dev)
- [Vitest](https://vitest.dev)
- The broader open source ecosystem

Special thanks to the DPG, GovStack, and broader digital public infrastructure communities for inspiring this work.
