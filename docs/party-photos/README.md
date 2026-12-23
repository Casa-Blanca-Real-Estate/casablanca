# Party photos

`tools/party-photos/` and `/api/party-photos` (`tools-src/party-photos/`). Built 2026-12-17 for the
holiday party photos, which go out Monday 12-21. Kimani asked for it: "they can just type in their name,
and it'll pull up all the photos that they're in."

## How it works

- **Albums.** The team makes an album on the Album tab. It starts **team only**. Ticking "Open to agents"
  lets anyone signed in to the Studio see it. The link to send is shown there.
- **Upload (team).** Drop the full-size JPEGs in. For each photo, the browser:
  1. makes a 2048 px gallery copy and a 600 px thumbnail;
  2. finds every face with face-api (`@vladmandic/face-api` from jsdelivr, about 12 MB of models, loaded
     once) and matches each one against the agents' headshots in the CMS (`cb-agents` → `pic.outputs`:
     the clean square first, then another output, then a raw JPEG);
  3. sends the original in 4 MB parts (the function's body cap is about 6 MB), then both copies, then the
     faces.
  The headshots' face descriptors are worked out on the first upload and kept (`r/<slug>`), so later
  sessions skip that step.
- **Matching.** The measure is face-api's euclidean distance. Under 0.45, with a 0.04 gap to the next
  person, a face counts on its own. Under 0.6 it goes to Review with a guess. Above that it goes to
  Review with no guess.
- **Review (team).** Each face to check is cropped from the gallery copy. The buttons are "Yes, <name>",
  "Not someone to tag", or type a name: a roster name, or anyone else (a guest, the office), who then
  becomes searchable too. "Re-match with what I've confirmed" adds every confirmed face to the match set
  and redoes the faces the matcher set. A face Kimani set himself is never changed. In the photo view,
  "Add someone" names a person whose face wasn't found.
- **Find (everyone signed in).** A visitor on the roster (matched by sign-in email) opens on their own
  photos. Anyone can type any name, or see all photos. "Download full size" downloads one photo.
  "Download all" makes a zip in the browser (JSZip, stored, not compressed).

## Storage

Blobs store `cb-party-photos` (strong consistency): `albums`, `secret` (the link-signing key, made on
first use), `p/<album>/<photo>` (one record per photo), `d/<album>/<photo>` (face descriptors, team
only), `f/<album>/<photo>/<orig|web|thumb>/<n>` (bytes), and `r/<slug>`. About 60 photos at 20 MB comes
to about 1.2 GB.

Image links are `/api/party-photos?img=<token>`: an HMAC over one file part, good for 24 hours, so `<img>`
tags work without a header. Reloading the page issues fresh ones.

## Access

The dashboard key is `partyphotos`, default level Everyone. The page itself sends a signed-out visit to
`/sign-in/`, and the function refuses anything without a sign-in. Uploads, tags, descriptors and deletes
are team only (`isTeam`).
