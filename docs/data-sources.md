# Drama data and source policy

STRAWBERRY loads the local catalogue from `data/dramas.json`. The catalogue is a
local preview data set; it does not call an external API.

## Files

- `data/dramas.json` contains drama records and uses schema version 3.
- `data/dramas.schema.json` describes the catalogue and drama record structure.
- `data/countries.json` maps ISO 3166-1 alpha-2 codes to English display names.
  The list includes country and territory codes so international productions can
  have more than one production-country tag. Its labels are bundled locally and
  are not looked up over the network.
- `data/genres.json` maps stable genre IDs to labels and groups (`genre`,
  `trope`, `setting`, or `tone`). Add a genre here before referring to it from a
  drama record.

The country names are a practical local reference based on .NET's English
`RegionInfo` labels, with the ISO entries lacking a local region culture
supplemented and several common display names normalized. Check the names and
codes against the current ISO 3166-1 list when refreshing this reference.

## Drama record fields

Each record has:

- `id`: stable, unique local identifier.
- `recordType`: `fictional-demo` or `real`.
- `blClassification`: `bl`, `bromance`, `bl-adjacent`, `not-bl`, or
  `unknown`. A fictional demo's value describes its intended story category,
  not a verified real-world series.
- `titles.original`: original title text and optional language code;
  `titles.alternate` is a list of alternate title text and optional language
  codes.
- `countryCodes`: one or more production-country codes from `countries.json`.
  Multiple codes are allowed for international co-productions.
- `genres`: one or more IDs from `genres.json`.
- `cast`: people with a name and optional role or character.
- `productionCompanies`: company names and optional country codes.
- `releaseDates`: `start` and `end`, each an ISO date (`YYYY-MM-DD`) or `null`.
- `episodeCount`: positive integer or `null`.
- `airingStatus`: `airing`, `upcoming`, `completed`, or `unknown`.
- `officialViewingLinks`: platform, HTTPS URL, official flag, and optional
  country and language availability lists. If supplied, availability lists
  must be arrays of valid country codes or non-empty language codes.
- `poster`: HTTPS URL and `imageCredit` details (attribution, HTTPS source URL,
  and license). Keep both values `null` unless the image is authorized and its
  credit is known. The demo cards use original CSS artwork, not poster files.
- `externalIds`: provider and ID pairs, with an optional HTTPS reference URL.
  This is storage only; no API is queried.
- `verification`: status, source records, and verification date.
- `lastUpdated`: ISO date or `null` when no update date is known.
- `dataProvider`: where this record came from.

Information sources live in `verification.sources`. Each source has a readable
`label` and an HTTPS `url`. For a verified record, include at least one source
and set `verification.verifiedAt` to the date it was checked. Pending records
may include candidate sources but must not have a verification date. Rejected
records keep the review date and supporting sources. The browser validates
these rules and checks country and genre references before rendering.

## Verification states

- `pending`: real-world record awaiting review. It is not presented as verified.
- `verified`: the key metadata has been checked against the listed sources.
- `rejected`: the record was reviewed and found unreliable or incorrect.
- `not-applicable`: reserved for fictional demo concepts; never use it for a
  real drama.

The four records currently in the catalogue are fictional interface examples.
Their titles, synopses, countries, and genres are not real-world drama facts.
They use `recordType: "fictional-demo"` and
`verification.status: "not-applicable"`. Do not add a real drama as a demo or
mark a demo as verified.

## Source quality

Prefer primary sources: production companies, broadcasters, official drama
sites, official streaming-service pages, or statements from credited
participants. Record the exact page used, not just a platform homepage. Use
secondary references only when primary information is unavailable, and review
important details against more than one reliable source before marking a
record verified. Never infer cast, dates, episodes, country credits, viewing
availability, or API IDs from fan edits or search snippets.

Viewing links must point to official legal availability pages. Poster URLs
must not be added unless the artwork is authorized for this use and its
attribution is recorded. Keep the provider, source URLs, verification date, and
last-updated date with every real-world record so another editor can audit it.

## Validation and local preview

Run `npm run validate:data` from the project directory to check the catalogue,
schema version, country and genre references, BL classifications, sources,
verification states, and image credits. The validator uses only built-in
Node.js modules; no packages or API keys are needed. In Windows PowerShell,
use `npm.cmd run validate:data` if the execution policy blocks `npm.ps1`.

Open the site through VS Code Live Server or another static localhost server;
the browser blocks catalogue `fetch()` requests on `file://` URLs. For a
temporary desktop-sized phone preview, open Chrome DevTools and toggle the
Device Toolbar (`Ctrl+Shift+M`). To use a real phone, expose the development
server on the computer's local network, then visit the computer's LAN address
and server port from a phone on the same Wi-Fi. No app, PWA, or installation is
required.
