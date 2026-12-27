# Print Styles

## Purpose

The Print page (`/prints`, linked from Family Book Export) makes a 24 × 18 in tree poster, an 8.5 × 11 in cover and optional story pages in four styles. Files are PDFs with 0.125 in bleed.

## Who Can Use It

Owners, admins and stewards, as with book drafts. Each download is written to the audit log.

## What Is Printed

- Living people: name only, or "Living" if names are turned off. Their dates, places and moves never reach the print engine. The person's title, subtitle and story text are printed as written.
- Someone still marked living but born 110 or more years ago is treated as having died. The page says so.
- The root person prints as "Our Family".
- Hidden people are left off. Their place is blank, not "Not yet found".
- "Record found" needs Confidence set to Confirmed on the person, plus a source or a saved record. A parent link being "confirmed" is not enough, because every link starts that way.
- Crossings draws journeys from Birthplace and Places Lived, using start years. A place needs coordinates saved somewhere in the family's records under the same name. Otherwise it is reported and left off the map.
- Photos are saved afresh, which removes location and camera details.

## Before Downloading

The preview lists faults and things to check. That list can reveal an adoption, so it is shown only on the page and is never in the download. A download with faults is named `family-print-DRAFT.zip`.

## Setup

The server needs Node 22+, Poppler and a Chromium (`PRINT_CHROME`, and `PRINT_NODE` if Node is not on the path). Without them the page says what is missing and the rest of the app is unaffected.

The Docker image includes all of them and sets the variables itself:

- In a container the app runs as root and Chromium's own sandbox is unavailable. So the engine and browser run as a separate `printer` account (`PRINT_USER`) that cannot read `DATA_DIR`. If the app runs as root and that account is missing, printing is refused.
- `docker/start.sh` closes `DATA_DIR` to other accounts on every start.
- `tini` starts the app and clears up finished browser processes. A custom start command on the host must keep the image's entrypoint.

Measured on 2026-12-27 with a 53-person family and no photo: the whole container peaked at 460 MB while printing, against 154 MB idle. Give the server 1 GB. At 400 MB, Crossings runs out of memory; the page says so and the app keeps running. The image grows from 324 MB to 520 MB compressed.

Before relying on it on a new host, make one print there in each style.

Chromium fetches fonts from Google Fonts and map outlines from jsDelivr. No names or places are sent. One print is made at a time, in a temporary folder that is deleted afterwards.
