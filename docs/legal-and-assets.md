# Licensing and asset provenance

## Software

No software licence has been selected and no LICENSE file is supplied. The repository is private; reviewer access does not grant redistribution rights. A deliberate licence decision and provenance review are required before a public open-source release. This document records evidence and questions, not unsupported ownership claims.

## Brand and visual assets

The current CYKEEN SVG/PNG inventory is recorded in [the brand report](cykeen-brand.md) and stored in `web/public/brand/`. The report states that a supplied CYKEEN logo image informed source SVG assets, with PNG sizes rendered from SVG in Chrome. The reference author's identity, acquisition terms and redistribution permission have not been independently verified. Confirm those terms before distribution. Ribbon/art components and CSS reside with frontend source; source availability alone does not establish rights to external references.

Historical visual reports describe locally constructed SVG/CSS graphics and state that no stock imagery or image-generation assets were used for that work. These are stated origins, not a complete independent provenance audit.

## Third-party materials

Lucide icons (`lucide-react`), Radix UI, React, Tailwind CSS and other npm/Python dependencies retain their respective licences. Manifests/lockfiles identify versions; inspect installed LICENSE/NOTICE files and upstream terms when preparing a distribution. Transitive/bundled packages may also require notices. No complete distribution notice bundle is claimed.

Review fonts, screenshots, documentation references and historical exercises for third-party or copied-source material before release. Original assignment/reference inputs and comprehensive attribution records are not available for every historical file. An absent notice does not prove original authorship. Raw screenshots/evidence remain ignored because they may contain local paths or session information.

## Outstanding decisions

- Select the software licence deliberately; do not imply an automatic grant.
- Confirm permission and attribution for the supplied brand reference.
- Inventory dependency/icon/font notices for the actual distribution.
- Resolve copied-source/reference gaps in historical material.
- Review screenshots and fixtures for privacy and distribution suitability.

## Portfolio preparation review ? 19 December 2026

[Direct-runtime dependency notice inventory](third-party-notices.md) preserves the installed upstream notices available during this pass. It is scoped to direct runtime packages and their installed versions; Python remains range-pinned rather than locked. Transitive/native distributions, development tools and externally supplied branding still require review.

The curated `docs/media/` captures are an intentional exception to the raw-evidence exclusion: only actual UI screenshots and a signed-in synthetic tour are selected after review. They contain `*.example.test` identities and disposable data, with no browser chrome, provider keys, invitation tokens or real customer information. Raw traces, cookie state, databases and logs remain ignored. The Intelligence output uses the documented deterministic test provider. See [the screenshot inventory](screenshot-inventory.md).

Retain historical exercises, the legacy client, dated reports and existing brand variants. No speculative asset deletion or history rewrite is included. Sharing private reviewer access does not resolve licence, brand-reference or historical copied-source provenance questions. Owner decisions remain required before changing repository visibility or granting redistribution rights.
