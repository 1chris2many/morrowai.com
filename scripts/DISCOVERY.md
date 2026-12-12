# Search and sharing pages

`npm run build` renders the reviewed public `news.json` into story pages,
edition pages and the existing eleven briefing pages, alongside the digest,
homepage and RSS. No source retrieval or model call is part of this build.

`data/discovery-manifest.json` assigns a stable path to each edition/item ID.
Keep this registry across builds and headline corrections. Removed items stop
producing pages, but their reserved paths remain in the registry. Cleanup
removes only previously generated paths recorded in the manifest. Handwritten
pages are outside its ownership. Never edit the generated HTML by hand.

Story headings, summary, context, attribution, disclosure and source links come
from the approved feed. Briefing prose, review dates, lifecycle status,
transcripts and recordings use the same renderer and verified audio as the
existing briefing index. Dates labelled “Edition” are edition membership;
they do not claim the event happened or was first published on that date.
Unknown first-publication times are omitted from structured data.

Persephone's dated Rig file
(`data/website-publication/editorial-YYYY-MM-DD/persephone/edition.json`) may
include an optional top-level `lead` containing a numeric digest item ID. The
publisher reads it directly and exports it in `news.json` as `editionLeads[date]`
only when the file's `editor` is `persephone`, its `edition` matches the date,
its `cards` contain that `id`, and the story has passed normal publication
admission. This ordering choice grants no publication authority. Invalid or
held choices are ignored with a reason in `state.json`'s `editionLeadWarnings`.
The edition page uses the lead for its title, first description headline, first
visible story and structured list. Remaining stories retain alphabetical order.
Absent choices preserve existing pages. Input card-array order alone does not
control the lead. Story pages, main digest order and RSS order are unchanged.

Persephone's reviewed search titles, descriptions and disclosure flags live in
`data/discovery-editorial.json`. Each entry includes a SHA-256 fingerprint of
the exact published content it was reviewed against. Story fingerprints cover
title, summary, why-it-matters and editorial note; theme fingerprints cover the
whole brief. A changed story or brief automatically falls back to an extractive
description until its metadata is reviewed again. The default is the first
summary sentence, then an approved description if the sentence is too long,
then a clause or word-boundary excerpt. Descriptions never use the analytical
why-it-matters text. Do not renew fingerprints without reviewing the copy.

RSS items link to their story page. Their historical GUIDs remain the original
digest anchors, which still work. The sitemap lists only canonical pages, with
lastmod changed only when a generated page's bytes change. Existing handwritten
pages have no invented lastmod. Search crawling and indexing are external
outcomes, not something a successful deployment can certify.

The generated `js/analytics-pages.js` adds only explicit public paths to the
existing Umami allowlist. Query strings, fragments, private referrers, DNT/GPC,
browser automation and opt-out behavior retain the existing privacy rules.
`images/discovery-share.png` is a 1200×630 rendering of the brand-only template
in `scripts/discovery-share.html`.

The existing Rig publisher validates manifest paths and checksums before
staging generated files, including withdrawals. It verifies changed resources
against the live site, with up to four small files in flight. Full page
verification is repeated once per Pacific day; shared indexes and core assets
are checked every run. Its existing schedule, editorial approvals, lock,
fast-forward-only deployment and ten-minute bound remain in force.

Run `npm test` before release. Tests cover source-copy preservation, stable
paths, withdrawals, metadata escaping, RSS identity, privacy, indexability,
mobile layout, links and narration. Rig's `test-website-discovery.ts` checks
the publication path boundary and live-verification cache separately.
