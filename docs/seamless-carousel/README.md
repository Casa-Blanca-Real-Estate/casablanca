# Seamless carousel maker

A folder of event photos in, one long Instagram strip out, cut into slides. A main photo is centred on each
slide and framed photos cross the slide edges, so a swipe reads as one continuous image (the style of the
Tristen Marin feature carousel in Drive). Cover art and an end logo, then drag, swap, crop and reorder by hand
before downloading every slide.

- Page: `tools/seamless-carousel/index.html` (Studio key `seamless`, team only by default; open it to everyone from
  the Access panel's tool levels)
- Layout engine: `assets/seamless-layout.js` (`window.SeamlessLayout`, DOM-free, unchanged from the artifact)
- API: `/api/seamless-carousel` (`netlify/functions/seamless-carousel.mts`, logic and tests in `tools-src/seamless-carousel/`)

## Where it came from

Kimani built it as a Claude artifact on 2026-12-23 for the holiday party post
([Seamless carousel maker](https://claude.ai/artifact/Uy37cBpJKe6h51vC1QtbSe)) and had its design doc written
([design doc](https://claude.ai/artifact/EtR2vYG1d8EzsmKo49hx1o)). The port (2026-12-24) keeps every control the
doc lists. What changed:

| In the artifact | In the Studio |
|---|---|
| Layout copy in the Claude account (artifact `db`) | Layout copy per signed-in person at `/api/seamless-carousel` (Blobs `cb-seamless-carousel`). Answers the doc's open question: the Studio keeps it, not the Claude account |
| "Ask Claude to pick" through the artifact's `sample` capability | The same contact sheets go to `/api/seamless-carousel` (`claude-opus-5-5`, low effort, structured output). Signed in only, 25 a person a day |
| "Use Claude's picks": 17 fixed holiday party file names | Removed (the doc's open item). The tray tags whatever Claude picked last instead |
| Holiday Party lettering always on slide 1 | A title art menu: None (default), the 2026 lettering as a preset, any Brand Assets image, or your own upload (kept in the browser) |
| Wordmark and end logo baked in | Same menus for both, defaulting to the Casa art. The Brand Assets library's PNG/JPEG images and colours join the menus |
| Downloads through the artifact's `downloads` capability | Plain browser downloads. The zip loads JSZip from cdnjs when asked (as Party photos does); if that fails, the files download one by one |
| Figtree, green header | Object Sans embedded, the Studio's look |
| Browser store `casa-seamless` | `cb-seamless-carousel` (a new origin starts empty anyway) |

Kept as the rule from the artifact's Dec 23 reload bug: nothing saves until the saved session has been read back
in, and a copy of the layout lives outside the browser. Adding the same folder on a fresh browser rebuilds it when
at least 60% of the photos match by file name.

## Casa and general parts

Everything Casa is one block near the top of the page, `window.STUDIO_BRAND`: the name, the default file name,
the Casa green option, the three pieces of art (as data URIs) and the Brand Assets endpoint. The personal version
Kimani wants later replaces that block, or sets it to `null`: the art menus then offer None and an upload, the
colours are white and black, the file name is "carousel" and the per-slide Logo buttons hide. Checked with
`null` on 2026-12-24: no errors.

## Defaults picked without Kimani (he's away until January)

- Team only at launch (`default: 'team'` in `studio-tools.ts`), like other new tools. Open it from the Access panel.
- Title art defaults to None; the holiday lettering is a preset in the menu.
- Year under the wordmark defaults to the current year.
- Claude's pick: 25 a person a day, at most 6 contact sheets (144 photos; more and the sharpest 144 go).
- Selection colour is the Studio lavender, not the artifact's gold.

## Checked (2026-12-24, local, Chromium)

Import of 14 photos, auto layout, drag, right-click menu, title art, per-slide wordmark, undo/redo, preview with
arrow keys, single-slide download (1080×1440), the zip (7 slides + strip), reload restore, Claude's pick and the
account copy against a stubbed API, rebuild on a fresh browser from the account copy, Brand Assets in the menus,
and the page with `STUDIO_BRAND = null`. Not checked: the real Claude call, real camera files and HEIC, Safari.
Screenshots: project files `seamless-carousel/screens/`.
