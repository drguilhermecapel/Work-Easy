#!/usr/bin/env node
// Fails when the production build grows past a gzip budget.
//
//   npm run build && npm run check:size            (reads dist/)
//   node scripts/check-bundle-size.mjs --dist <dir> [--json]
//
// What is measured (gzip with node:zlib at its default level; a CDN serving brotli sends less).
// Only dist/index.html and dist/assets are read, so the 13k prerendered pages do not matter.
//
//   initial   every script and stylesheet that index.html loads (entry, modulepreload, css):
//             what any first visit pays before the app can draw anything.
//   home      initial + the Home page chunk + the catalog chunk: the real cost of the landing
//             page (the catalog data is what the home and the search need at first paint).
//   route     the largest lazy chunk that is not initial and not catalog data: a page chunk
//             above this means the page pulled in a big dependency by accident.
//   catalog   catalog/areas.json (44 areas, 1,710 occupations with their synonyms).
//   policies  catalog/policies.json: loaded only by the pages that show the rules of a service.
//   css       all stylesheets except optional groups (map, mobility, dark theme).
//   theme     the optional dark theme stylesheet (revision of 2026-12-15 below).
//   total     every script, so a forgotten dynamic import of a heavy library shows up.
//
// How the budgets were chosen. Measured on 2026-11-08 with this script on a `vite build` of the
// head of plan/e5-acessibilidade-desempenho, built with VITE_SUPABASE_URL and
// VITE_SUPABASE_PUBLISHABLE_KEY set (the production configuration; the demo build without them
// measures 109.4 kB initial and passes too). Each budget is the measured figure plus about 15% of
// headroom, rounded up to a multiple of 5 kB (css gets about 35%, because Tailwind adds utilities
// as the screens are written). The route budget is absolute: a page chunk is small by design, so
// a jump past 15 kB means a big dependency arrived by accident. The headroom absorbs normal growth
// of the screens; crossing it means someone should look at what was added, not that the number
// is wrong. To raise a budget, change it here in the same pull request and say why in its text.
//
//   measured (kB gz)   initial 164.3 | home 281.1 | route 6.9 | catalog 114.7 | policies 134.9
//                      css 11.9 | total 594.6
//   budget   (kB gz)   initial 191   | home 325   | route 15  | catalog 135   | policies 155
//                      css 16   | total 680   (first revision; see the one of 2026-11-24 below)
//
// Revision of 2026-11-24. Two things were found when this script started to run in CI:
//   - initial measured 229.4 kB: pages/prototype/redirects.tsx imported the catalog statically and
//     pulled areas.json into the entry chunk. The redirects are now a lazy chunk and initial is back
//     to 114.7 kB on the demo build (the catalog is its own chunk again: 114.6 kB). Budget unchanged.
//   - policies measured 192.1 kB against 155: the fourth verification round of the catalog added the
//     list of sources to each policy (about 338 kB of the 1.8 MB of JSON). Instead of raising the
//     budget, policies.json is now cut per area at build time (policiesByArea.ts): a page loads the
//     chunk policies-<area> of its own area. The figure is the largest area, 8.4 kB gzip, which is
//     what any page pays; all 44 together are 232.0 kB (more than the 192.1 kB of the single file,
//     because small files compress worse) and are fetched only by the few screens that need every
//     rule. Budget: 8.4 kB plus about 15%, 10 kB. `total` no longer counts the area chunks: it was
//     632.0 kB with the single file. Without the rules it is 441.7 kB in the demo build and 522.5 kB in the
//     production build (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY set: supabase-js is about 80 kB), which
//     is the one the deploy measures: budget 600 kB (522.5 plus about 15%). The first figure given for this
//     budget, 510 kB, came from the demo build and would have failed the first production deploy.
//     `policiesAll` is reported by --json and has no budget.
//
// The elective MapLibre 5.24.1 CSP renderer, its dedicated worker and CSS measure
// 371 kB gzip together. Their separate 415 kB ceiling includes about 12% headroom.
// Revision of 2026-12-10: maplibre-gl 6.4.1 -> 6.20.0 (Dependabot group, PR #216) brought the
// group to 462.1 kB in CI. The product owner chose to keep the update and raise the ceiling
// to 470 kB (about 2% headroom). The map stays lazy: the shell budgets are unchanged.
// The shell keeps its original budgets. A map asset loaded by index.html counts there.
//
// Revision of 2026-11-28 (O17 stage 5: family, third parties, companies and fleets). The optional
// mobility journeys gained the pages of groups, company and fleet, the views of the invite page, the
// pieces mounted in the quote form and on a leg, and the operator console of ride accounts: 23 new
// lazy chunks, the largest (FleetPanel) with 6.8 kB, and six small shared ones, most of them cut out of
// the stage 4 chunks once the new screens began to share them. Measured on the production configuration
// (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY set), with the same list of names on both builds:
//   mobility   62.2 kB before -> 128.1 kB after (110.1 kB on the demo build that CI measures)
//   route      13.6 kB before ->  13.2 kB after (RideDriverIdentity; every new chunk is far below 15 kB)
//   initial   177.0 kB before -> 178.2 kB after (ten error sentences and four route entries; budget unchanged)
//   total     550.6 kB before -> 552.3 kB after (budget unchanged)
// Nothing heavy arrived: it is screen code, loaded only by who opens those pages. Budget for the group:
// 128.1 kB plus about 15%, 150 kB. The per-page limit of 15 kB and every other budget stay as they were.
//
// Revision of 2026-11-28 (O17 stage 6: modalities). The group gained the catalog page of modalities, its
// three panels (seat in a line van, hourly block, intercity trip) and their shared quote card and state, the
// reserve and extension panels mounted on a leg, the assistance options of the quote form, the driver inbox
// of the modes and the operator page of van departures: 12 new lazy chunks, the largest (Modalidades) with
// 5.8 kB, 26.5 kB together. Corridas grew to 11.7 kB (mode labels and the two lazy panels) and Motorista to
// 10.1 kB. Measured on the production configuration, with the same list of names on both builds:
//   mobility  157.7 kB on the production build (133.3 kB on the demo build that CI measures), over 150
//   route      13.2 kB (RideDriverIdentity, unchanged; every new chunk is far below 15 kB)
//   initial   179.0 kB (eight new error sentences and two route entries; budget unchanged)
//   total     553.3 kB (budget unchanged)
// Screen code only, loaded by who opens those pages. Budget for the group: 157.7 kB plus about 15%,
// rounded up to 185 kB. The per-page limit of 15 kB and every other budget stay as they were.
//
// Revision of 2026-11-28 (O17 scoreboard, DD126). The group gained the operator page of the scoreboard and
// its three lazy panels with two shared pieces: six chunks, 9.1 kB together on the demo build, the largest
// (RideScoreboard) with 2.6 kB. Mobility measured 144.8 kB on the demo build. Every budget stays as it was.
//
// Revision of 2026-11-29 (O17 production measurement). The explicit mobility list had missed the later
// modality panels, operating registries, activation panels and measured routes. On builds with the same
// fictitious public Supabase configuration, the base 5632d0d already measured 628.9 kB `total`; main 29dbb21
// measured 649.8 kB, a 20.9 kB increase. The initial load was 182.2 -> 182.3 kB, within the unchanged 190 kB.
// Forty mobility chunks with unambiguous names account for 87.5 kB previously charged to `total`.
// Assigning them to their existing group changes its measure from 170.9 to 258.4 kB and `total` to 562.3 kB.
// Its ceiling is now 300 kB (about 16% headroom); initial/home/route/total and all other ceilings stay fixed.
// Generic `labels` and `ui` chunks remain in `total`, because those names also belong to other features.
// This corrects attribution, not compression: allScripts is unchanged and remains visible in both reports.
// Lazy imports defer execution, but the PWA precaches emitted JavaScript except the excluded map assets;
// the optional group is not a claim that only visitors opening those pages download their bytes.
//
// Revision of 2026-12-15 (optional dark theme, DD149). theme-dark.css is a stylesheet of its own, asked for by
// lib/theme.ts only when a visitor turned the dark theme on in "Minha conta"; index.html does not load it.
// It measures 1.9 kB gzip. `css` was at 15.7 kB of 16 before it and stays at 15.7 kB: the theme is
// measured apart, like the map stylesheet, with a ceiling of 3 kB (1.9 kB plus headroom for the screens it
// does not cover yet, rounded up). If it is ever imported on first load it is charged to `initial` and to
// `css` like any other stylesheet. As with the mobility group, "optional" is about what the page asks for:
// the service worker precaches the file with the rest of the app, so every browser that registers it
// downloads those 1.9 kB in the background, whether or not the theme is used.
// Every other budget stays as it was.
//
// Revision of 2026-12-21 (plan FD-01, journey measurement). The ride screen and services/rides.ts call
// trackStep (start and end of the journey, of the price and of the request): 300.1 kB on the CI build, over
// 300. The mobility ceiling goes to 302 kB. It comes back down in plan package CP-13, when the old ride
// screen is retired. Every other budget stays as it was.
//
// Revision of 2026-12-21 (plan SC-01, simple menu). The old menus and the simple one (4 destinations,
// ui_journeys.cliente) ship side by side with the first screen until the old one is retired: 190.3 kB on the CI
// build, over 190. The initial ceiling goes to 191 kB. It comes back down to 190 in plan package SC-14, when the
// old menus leave. The account copy and the full journey hook were kept out of the first screen to make it 0.4 kB.
//
// Revision of 2026-12-21 (plan SC-04, simple sign-in). The old and the simple sign-in (send at the sixth digit,
// errors tied to the field, terms in a sheet, ui_journeys.cliente) ship side by side: 602.3 kB on the CI build,
// over 600. The total ceiling goes to 606 kB, leaving room for the next screens of the client journey. It comes
// back down to 600 in plan package SC-14, when the old screens are retired. The terms sheet loads on demand.
//
// Revision of 2026-12-21 (plan SC-02, search that understands lay phrases). The lexical engine
// (catalog/lexicalSearch.ts), its curated problem terms (catalog/intents.json) and the exits of a search with no
// result (components/catalog/SearchFallback.tsx, with its copy) are asked for only on the first focus of a search
// field while ui_journeys.cliente is on: three lazy chunks, never on the first load. The catalog stays at 135 kB
// (areas.json alone is close to it) and `total` has no room, so they are measured apart in a group of their own,
// `busca`, with a ceiling of 10 kB. If one of them is ever imported on first load it is charged to `initial`. As
// with the other groups, the service worker still precaches them. Every other budget stays as it was.
//
// Revision of 2026-12-21 (plan SC-03, simple Home). The old Home and the one-question Home (ui_journeys.cliente)
// ship side by side; the new one is its own chunk, asked for only by devices with the switch on: 609.7 kB on the
// CI build, over 606. The total ceiling goes to 612 kB. It comes back down to 600 in plan package SC-14, with
// SC-01 and SC-04, when the old Home, menus and sign-in are retired.
// Revision of 2026-12-21 (plan CP-01 and CP-03, single ride screen). The current ride page and the single screen
// (ui_journeys.corrida) ship side by side, with "Avise-me" and the visitor list of other apps: 612.2 kB on the
// CI build, over 612. The total ceiling goes to 614 kB. It comes back down in plan packages CP-13 and SC-14, with
// the old screens.
// Revision of 2026-12-21 (plan CP-02, single address field). The single field (local suggestions, number,
// position, pin, Casa and Trabalho) lives beside the old one inside the ride group: 304.4 kB on the CI build,
// over 302. The mobility ceiling goes to 305 kB. It comes back down in plan package CP-13, with the old field.
// Revision of 2026-12-21 (plan LO-05, "Hoje" screen of the administration). The new entry of /admin (one read,
// 8 counters, the stuck requests and the grouped menu) adds to the admin pages: 614.8 kB on the CI build, over
// 614. The total ceiling goes to 616 kB. It comes back down with the old screens in CP-13 and SC-14.
// Revision of 2026-12-21 (plan LO-06, gate scoreboard on the Painel). The board of the 4 gate levels (one read,
// value, target and what is missing per gate) adds to the admin pages: 617.1 kB on the CI build, over 616. The total
// ceiling goes to 618 kB. It comes back down with the old screens in CP-13 and SC-14.
// Revision of 2026-12-21 (plan LO-07, recruiting channel). The first load sat at 195,517 bytes on a local build,
// 67 bytes under 191 kB, and the CI build of 01082ac landed on the line (191.0 kB, over). The initial ceiling goes
// to 192 kB, for about 1 kB of margin. It comes back down with the old screens in CP-13 and SC-14.
// Revision of 2026-12-21 (plan SC-05, request in 3 decisions). The guided request is a lazy page (about 4.9 kB)
// next to the old one, which stays until SC-14: 623.3 kB on a local build, over 618. The total ceiling goes to
// 624 kB. It comes back down when SC-14 retires the old request screen (about 7.7 kB).
// Revision of 2026-12-21 (plan SC-06, live wait of a request). The live block is lazy (about 2.9 kB) and the request
// screen keeps both versions until SC-14 (about 2 kB more): 629.7 kB on a local build, over 624. The total ceiling
// goes to 631 kB. It comes back down with SC-14.
// Revision of 2026-12-21 (plan SC-07, city question). The panel "Não é de São Paulo?" is lazy (about 2.7 kB) and
// stays after SC-14, unlike the screens above: 633.1 kB on a local build, over 631. The total ceiling goes to 634 kB.
// Revision of 2026-12-21 (plan SC-08, real times, address and contact). Choosing a time, the address form and the
// agreement block are lazy (about 5.5 kB together) and the request screen keeps the old typed form until SC-14:
// 640.1 kB on a local build, over 634. The total ceiling goes to 641 kB. About 1 kB comes back with SC-14.
// Revision of 2026-12-21 (plan SC-09, Pix in one tap). The Pix panel is lazy (about 2.1 kB) and its texts ride with
// the booking screen, next to the old payment form, which stays until SC-14: 643.1 kB on a local build, over 641.
// The total ceiling goes to 644 kB. About 1.5 kB comes back with SC-14.
// Revision of 2026-12-21 (plan SC-10, finish and review in one screen). The client's booking flow is lazy (about 3 kB)
// and the old actions and review form stay for the provider and the switched-off journey: about 648 kB on a local
// build, over 644. The total ceiling goes to 649 kB. The old review form comes back with SC-14.
// Revision of 2026-12-21 (plan QT-02, registration in one screen). The new registration is a lazy page with its two
// fields and texts (about 7 kB) next to the four-card form, which stays until QT-14: 654.7 kB on a local build, over
// 649. The total ceiling goes to 656 kB. It comes back down when QT-14 retires the old form.
// Revision of 2026-12-21 (plan QT-03, documents by stage). The plan reader, the two upload fields and the texts by
// stage: 656.5 kB on a local build, over 656. The total ceiling goes to 660 kB. It comes back down with QT-14.
// Revision of 2026-12-21 (plan QT-04). The document and selfie by camera and the background-check guide, a lazy page
// next to the old registration, took `total` to about 663 kB. The ceiling goes to 665 kB. It comes back down in plan
// package QT-14, when the old registration screen goes.
//
// No dependencies. Exit code 0 = within budget, 1 = over budget, 2 = no build to read.
// Plan QT-06 (21/12/2026): the review of a registration on one screen (photos side by side, ready reasons, one-tap
// decisions), loaded only by administrators, took `total` to 666.7 kB. The ceiling goes to 668 kB.
// Plan QT-07 (22/12/2026): the home with one next step, lazy, next to the old panel, took `total` to 671.6 kB. The
// ceiling goes to 673 kB. It comes back down in QT-14, when the old panel goes.
// Plan QT-09 (22/12/2026): the live requests with one-tap acceptance, lazy, next to the old list, took `total` to
// 678.6 kB. The ceiling goes to 680 kB. It comes back down in QT-14, when the old list goes.
// Plan QT-10 (22/12/2026): the short proposal, quote and agenda, lazy, next to the old forms, took `total` to 683.6 kB.
// The ceiling goes to 685 kB. It comes back down in QT-14, when the old forms go.
// Plan QT-11 (22/12/2026): the earnings screen and the receiving account in three steps, lazy, next to the old page,
// took `total` to 690.8 kB. The ceiling goes to 692 kB. It comes back down in QT-14, when the old page goes.
// Plan FD-07 (22/12/2026): the live inbox and the line that says how old the screen is, lazy, took `total` to 692.1 kB.
// The ceiling goes to 694 kB. It comes back down in SC-14 and QT-14, when the old screens go.
// Plan FD-10 (22/12/2026): the notices on the device, the home screen card and their switch in the account, all lazy,
// took `total` to 697.9 kB. The ceiling goes to 700 kB. It comes back down in SC-14 and QT-14, when the old screens go.
// Plan FD-12 (22/12/2026): the administrator's screen "O que está ligado", its texts and the ride signals panel, all
// lazy and never loaded by the public, took `total` to 706.8 kB. The ceiling goes to 709 kB. It comes back down in
// SC-14 and QT-14, when the old screens go.
// Plan CP-04 (22/12/2026): the price before the request, next to the old quote form, took the ride group to 306.5 kB on
// the CI build, over 305. The mobility ceiling goes to 308 kB. It comes back down in CP-13, with the old form.
// Plan CP-05 (22/12/2026): confirming the pickup and asking for the ride on the same screen took it to 308.4 kB.
// The ceiling goes to 311 kB, with the same return in CP-13.
//
// Plan CP-06 (22/12/2026): the wait for a driver, in a chunk of its own that loads only for a ride already asked for,
// took it to 311.3 kB. The ceiling goes to 313 kB, with the same return in CP-13.
//
// Plan CP-07 (22/12/2026): the driver on the way (card, boarding code, messages), also a chunk of its own, took it to
// 316 kB. The ceiling goes to 318 kB, with the same return in CP-13.
//
// Plan DM-02 (22/12/2026): the driver online (button, consent, GPS and heartbeat), a chunk of its own that only the
// driver's screen loads, took it to 319.8 kB. The ceiling goes to 322 kB, with the same return in CP-13.
//
// Plan DM-04 (22/12/2026): the driver's own screen (about 8.2 kB) next to the full panel, whose pieces the bundler now cuts
// into files both screens share and compress worse apart, took it to 336 kB. The ceiling goes to 338 kB, with the same
// return in CP-13. The first load got smaller: the driver screens and the ride extras sit behind one small door each.
// Icons and small shared pieces cut out with it (0.6 kB) took `total` to 709.1 kB: its ceiling goes to 710 kB.
//
// Revision of 2026-12-22 (plan DM-05). The offer on the whole screen, its sound and vibration (@capacitor/haptics) and
// the notices of the driver add 3.5 kB. The notices are heard from the opening of the app, so the bundler cut
// `driverPush` and `rideSignals` out of the ride screens: they are named in the group, and so is `RidePointInput`
// (3.8 kB), a field only ride screens use and that was charged to `total`. The group measures 342.6 kB and its ceiling
// goes to 345 kB, with the same return in CP-13; `total` goes back to 706.2 kB and keeps its 710.
//
// Plan CP-08 (23/12/2026): the car on the map, the trip step and the colour of the car, whose chunks load only with a
// ride under way, took the group to 345.8 kB. The ceiling goes to 347 kB, with the same return in CP-13.
// The list of lazy chunks in the first file grew with their names and left 37 bytes under 192 kB, less than one build
// differs from another. The initial ceiling goes to 193 kB, with the same return in CP-13.
//
// Plan CP-09 (23/12/2026): the emergency button, the button that shares the trip and the page of whoever has the link,
// in chunks of their own, took the group to 350.7 kB. The ceiling goes to 352 kB, with the same return in CP-13. The
// styles of the ride screens (journey.css), now shared with that page, left the file of `DirectRideRequest` for one of
// their own: they stay in this group, by their kind, since lib/journey.ts gives its name to a script of the app.
//
// Plan CP-10 (23/12/2026): paying the finished ride by Pix, in a chunk of its own, took the group to 353.2 kB. The
// ceiling goes to 355 kB, with the same return in CP-13.
//
// Plan CP-11 (23/12/2026): the end of the trip, its tip and the list of trips, in chunks of their own, took the group
// to 358.3 kB. The ceiling goes to 360 kB, with the same return in CP-13.
//
// Plan CP-12 (23/12/2026): changing the trip and giving it up, in chunks that load only with a ride under way, took the
// group to 362.9 kB. The ceiling goes to 365 kB, with the same return in CP-13.
//
// Plan DM-10 (23/12/2026): the driver's earnings of today and of the week, in a chunk that loads only when opened or at the
// end of a ride, took the group to 365.1 kB. The ceiling goes to 367 kB, with the same return in CP-13.
//
// Plan DM-11 (23/12/2026): the driver's registration in steps (questions, 7 photos and the answer of the team) is one lazy
// chunk of 5 kB: the ceiling of the group goes from 367 to 373 kB, with the same return in CP-13. It shares the camera step of
// the professional's registration, which so became a chunk of its own: 1 kB more in the application, whose ceiling goes
// from 710 to 712 kB until the old registration leaves (QT-14).
//
// Plan DM-12 (23/12/2026): the prices of the rides on a screen of the administration are 5 kB that only an administrator
// downloads, but the total counts every page: its ceiling goes from 712 to 717 kB, with the same return in QT-14.
//
// Plan DM-14 (23/12/2026): the page of the use and the limits of the rides, also only for an administrator, is 2 kB: the
// ceiling of the total goes from 717 to 719 kB, with the same return in QT-14.
//
// Plan QT-13 (23/12/2026): the waiting list of who wants to drive is one lazy piece of 2 kB. The ceiling of the total goes from
// 719 to 722 kB, and of the rides group from 373 to 374 kB, with the same return in QT-14 and CP-13.
//
// Plan SC-11 (23/12/2026): booking at once adds 2.4 kB to the lazy screens of the request, of /agendar and of the services.
// The ceiling of the total goes from 722 to 725 kB until the old request leaves (SC-14).
//
// Plan SC-12 (24/12/2026): calling now adds 3.2 kB to the lazy screens of the request and of who works. 725 to 729 kB, same exit.
//
// Plan QT-12 (24/12/2026): the balance and the Pix key add 1.4 kB to the lazy screen of the earnings, and the three new
// error texts 0.1 kB to the first load. 729 to 733 kB and 193 to 194 kB, same exit.
//
// DD231 (24/12/2026): the corrections of the review added 0.9 kB, which left no room for what changes between builds of the
// same code. The commit is part of the build, so the names of the files and the total move by up to 0.4 kB: 732.9 to 733.2 kB
// with the values of the CI, 733.1 to 733.5 kB with values like the ones of production. 733 to 735 kB, same exit.
//
// DD237 (25/12/2026): the simple screens become what everybody sees. The ones that were still the old page with a few
// blocks changed (the client's booking, the job page, the registration in parts, clients, price and charges of who
// works, the account and the driver's door) are now lazy pages of their own next to the old ones, which stay until
// SC-14, QT-14 and CP-13: 808.7 kB with the values of the CI, 809.0 kB with values like the ones of production. The
// ceiling of the total goes from 735 to 812 kB, with room for what moves between builds of the same code, same exit.
// Nobody downloads both versions of a page. The first load keeps its 194 kB and measures 192.7: with the data of the
// company it would be 194.6 and stop the publication, so what no screen uses left it (lib/noIceberg.ts, the environment
// written twice), and the CI now builds with values as long as the ones of production.
//
// DD240 (26/12/2026): the Terms of Use tell how a kept payment works, 1.4 kB more in a text that only the page of the
// Terms downloads. 812.4 kB; the ceiling goes from 812 to 815 kB, with room for what moves between builds, same exit.
//
// DD249 (29/12/2026): help, emergency and the changed price on the simple ride screens, instead of the old page, and the
// ride under way on the Home of who has one. The pieces that load only with a ride were
// named in their group, which goes from 370.5 to 381.1 kB (2.5 of them were already there, inside another file). The
// ceiling goes from 374 to 384 kB. Nobody without the rides downloads any of it.
//
// DD250 (30/12/2026, plans SC-14, QT-14 and CP-13): the old screens and the choice between the two versions are gone, so
// every "same exit" above is paid. Measured on the CI build: initial 192.4 -> 190.0, Home 314.7, CSS 14.3 -> 13.7 and
// total 806.5 -> 747.6 kB. Those ceilings follow, each with a few kB of room for what moves between builds. The rides
// stay at 384 (379.3 measured): their full panel is still used by the transport of a booking, so it only changed files.
// The 600 kB of plan SC-14 stay out of reach: what came after it (area pages, one-tap booking, call now) is in use, not
// left over.
//
// DD255 (31/12/2026): the texts and fields of the review of the database functions add 0.3 kB, and what moves between
// builds of the same code no longer fitted: 756.1 to 757.2 kB in 54 builds with other commits (756.0 to 756.9 before).
// A build that goes over stops the publication of the site after the database is already updated. The ceiling goes from
// 757 to 758 kB.
//
// DD256 (01/01/2027): the change of account of #303 adds 1.0 kB and the notice of a receiving account in analysis 0.4 kB.
// Builds of the same code with other commits: 757.6 to 758.2 kB in 12 of #303, 757.8 to 758.6 kB in 14 with both. The
// ceiling goes from 758 to 760 kB, so that no commit stops the publication halfway. Initial/page limits unchanged.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const BUDGETS_KB = {
  initial: 192,
  home: 320,
  route: 15,
  catalog: 135,
  policies: 10,
  css: 15,
  theme: 3,
  maps: 470,
  mobility: 384,
  shifts: 105,
  busca: 10,
  // #297: mandatory Asaas identification and support links on payment screens took it from 756 to 757 (756.2 measured in
  // CI); DD255 to 758 and DD256 to 760, both above. Initial/page limits unchanged.
  total: 760,
};

const LABELS = {
  initial: 'carga inicial (scripts + css do index.html)',
  home: 'início (carga inicial + Home + catálogo)',
  route: 'maior página carregada sob demanda',
  catalog: 'dados do catálogo (areas.json)',
  policies: 'regras de uma área (maior policies-*)',
  css: 'CSS do aplicativo',
  theme: 'tema escuro opcional (folha de estilo)',
  mobility: 'jornadas opcionais de mobilidade',
  shifts: 'plantões e leitura de QR Code sob demanda',
  maps: 'mapa opcional (motor, worker e estilos)',
  busca: 'busca por frase sob demanda (motor e termos)',
  total: 'JavaScript do app sem os grupos medidos à parte',
};

/** `Home-AbC123xY.js` -> `Home`. */
export const chunkName = file => file.replace(/-[A-Za-z0-9_-]{8}\.(?:js|css)$/, '');

/** Gzip size in bytes of every script and stylesheet in `<dist>/assets`, and which of them index.html loads. */
export const measureDist = dist => {
  const assets = join(dist, 'assets');
  const indexPath = join(dist, 'index.html');
  if (!existsSync(assets) || !existsSync(indexPath)) throw new Error(`nenhum build em ${dist}: rode "npm run build" antes.`);

  const files = new Map();
  for (const file of readdirSync(assets)) {
    if (!/\.(?:js|css)$/.test(file)) continue;
    files.set(file, gzipSync(readFileSync(join(assets, file))).length);
  }
  const html = readFileSync(indexPath, 'utf8');
  const initial = new Set([...html.matchAll(/(?:src|href)="(?:\.?\/)?assets\/([^"]+\.(?:js|css))"/g)].map(match => match[1]));
  return { files, initial };
};

/** The measured figures, in bytes, that the budgets are compared with. */
export const summarize = ({ files, initial }) => {
  const sum = names => [...names].reduce((total, name) => total + (files.get(name) ?? 0), 0);
  const named = name => [...files.keys()].filter(file => chunkName(file) === name && file.endsWith('.js'));
  // policies-<area>: the rules of one area (policiesByArea.ts), data like the catalog
  const isPolicies = file => file.endsWith('.js') && chunkName(file).startsWith('policies-');
  const policyFiles = [...files.keys()].filter(isPolicies);
  const isData = file => chunkName(file) === 'catalog' || isPolicies(file);
  // MapLibre's renderer, dedicated worker and stylesheet have a
  // separate combined budget. Never exempt them when imported on first load.
  const mapAssets = new Set([...files.keys()].filter(file => !initial.has(file) && (
    (file.endsWith('.js') && [
      'maplibre-gl-csp', 'maplibre-gl-csp-worker',
      'maplibre-gl', 'maplibre-gl-worker',
    ].includes(chunkName(file))) ||
    (file.endsWith('.css') && chunkName(file) === 'maplibre-gl')
  )));
  // The dark theme stylesheet, when lib/theme.ts fetches it on demand. Loaded by index.html it is plain CSS.
  const themeAssets = new Set([...files.keys()].filter(file =>
    !initial.has(file) && file.endsWith('.css') && chunkName(file) === 'theme-dark'));
  // Independently loaded rider, driver and operations screens in the authenticated build.
  // All these chunks still face the 15 kB page limit; an eager import is charged to the shell.
  // O17 E4 measured 60.4 kB together, with a 72 kB ceiling; E5 measured 128.1 kB, with a 150 kB ceiling;
  // E6 measured 157.7 kB, with a 185 kB ceiling; the complete explicit list measures 258.4 kB,
  // with a 300 kB ceiling (revisions of 2026-11-28 and 2026-11-29 in the header).
  const mobilityNames = new Set(['Corridas', 'Motorista', 'Operacao', 'RideDriverIdentity', 'RideAftercare',
    'driverLabels', 'rideSafety', 'RideCheckout', 'RidePilot',
    // O17 E5, who rides and who pays: the invite page and its views, groups, companies, fleets and their console
    'Convite', 'RiderInvite', 'GuestInvite', 'AccountInvite', 'InviteRider', 'FundingChoice', 'UseVoucher',
    'Grupos', 'FamilyPanel', 'CompanionPanel', 'DependentPanel',
    'Empresa', 'Members', 'Programs', 'Approvals', 'GuestDesk', 'Invoices', 'InviteLink',
    'Frota', 'FleetPanel', 'RideParties', 'RidePartyPrograms', 'RidePartyManual',
    // Shared pieces the bundler cuts out of those screens. `Ensaio`, `DriverConsole`, `rides`, `state` and `common`
    // were inside the E4 chunks and became chunks of their own once the E5 screens started to share them. `state`,
    // `common` and `shared` are plain names: a module of another area that the bundler turns into a chunk with one
    // of them would be counted here, so give such a module a name of its own.
    'Ensaio', 'DriverConsole', 'rides', 'rideParties', 'rideBusiness', 'rideFleets', 'ridePartiesAdmin',
    'ridePartyUi', 'ridePartyFormat', 'state', 'common', 'shared',
    // O17 E6, modalities: the catalog page, its panels (seat van, hourly block, intercity), the reserve and
    // extension panels of a leg, the assistance options of the quote form, the driver inbox and the operator page
    'Modalidades', 'ShuttleSeats', 'HourlyBlock', 'Intercity', 'ModeQuoteCard', 'ReservePanel', 'ExtensionPanel',
    'AccessOptions', 'DriverModeTasks', 'RideModes', 'modeState', 'rideMarket', 'rideModes',
    // O17 scoreboard (DD126): the operator page, its three lazy panels, their shared pieces and the service
    'RideScoreboard', 'RideScoreboardJourneys', 'RideScoreboardCriteria', 'RideScoreboardEvidence',
    'rideScoreboardFormat', 'rideScoreboardUi', 'o17Scoreboard',
    // Later E6 modality journeys and their shared service chunks
    'TaxiMotoPanel', 'TaxiRefusalSlot', 'SharedPanel', 'TransitPanel', 'TransitRequests', 'RentalPanel',
    'AutonomousPanel', 'rideShared', 'rideTaxiMoto', 'rideTransit',
    // Operating registries, including the forms and exact-reference review delivered by PR #74
    'RideModeLines', 'RideModeDepartures', 'RideModeBlocks', 'RideModeCorridors', 'RideModePolicies',
    'RideModeTaxiMoto', 'RideModePoolRegistry', 'RideModePoolSchedule', 'RideModeTransit', 'RideModeRental',
    'RideModeAutonomous', 'RidePartyRegistry', 'rideModeRegistryUi', 'rideRegistryUi',
    // Measured routes and account ownership; the map engine still has its own separate budget
    'RouteCases', 'rideRoutes', 'Ownership', 'rideOwnership', 'ErasureGroups',
    // Guided ride request of /corridas (trajectory, when and how, price) and its quote form, lazy since Package B
    'RideRequestFlow', 'QuoteForm',
    // DD250: the full panel (transport of a booking, and what only it does), cut out of Corridas
    'PassengerArea',
    // Activation console; names shared with unrelated features (`labels`, `ui`) deliberately stay out
    'RideActivation', 'NetworkPanel', 'AreaPanel', 'ModalityPanel', 'MethodsPanel', 'SafetyPanel', 'PspPanel',
    'StaffingPanel', 'ProposalsPanel', 'useEvidence', 'OrgBillingPanel', 'FleetReceivingPanel',
    // The choice of the two points, and the maps it opens
    'DirectRideRequest', 'RideCityMap', 'RideMapOnDemand',
    // Plan CP-06: the wait for a driver, loaded only for a ride already asked for
    'RideSearchingStep',
    // Plan CP-07: the driver on the way, and the pieces both steps share
    'RideArrivingStep', 'RideNoticeChoice', 'DriverOnline', 'driverPresence', 'presenceStore',
    // Plan DM-04: the driver's own screen, and the pieces of the full panel it shares and the bundler cut out
    'DriverArea', 'RideExtras', 'ridePanels', 'driverPanels', 'RideAmendmentPanel', 'RideOrderPayments',
    'rideLocalMap', 'DriveMode', 'DriverDossier', 'DriverEconomics', 'DriverPresenceKeeper',
    'DriverShifts', 'DriverWorkspace', 'DriverSignals', 'RideChat', 'driverDossier',
    'driverNav', 'useDriverConsole', 'useDriverPresence', 'driverJourney', 'RideLoading',
    // Plan DM-05: the notices of the driver, and the point field of the ride forms
    'rideLiveSupabase', 'driverPush', 'rideSignals', 'RidePointInput',
    // Plan CP-08: the ride followed on the map, and the colours of the cars
    'RideTripStep', 'RideTripMap', 'cores',
    // Plan CP-09: the emergency button of both steps, and the trip shown by a link
    'RideEmergencyButton', 'RidePublicTrip', 'rideShare', 'invitePage',
    // Plan CP-10: paying the finished ride
    'RidePayStep', 'ridePayment',
    // Plan CP-11: the end of the trip, its tip and the list of trips
    'RideEndStep', 'RideHistory', 'RidePixCode', 'fim',
    // Plan CP-12: another destination, a stop or giving up, with the ride under way
    'RideChangeTrip', 'RideCancelDialog', 'mudar', 'rideAmendments',
    // Plan DM-10: the driver's earnings of today and of the week
    'Earnings', 'driverEconomics',
    // Plan DM-11: the driver's registration in steps
    'Signup',
    // DD237: pieces of the ride screens that the bundler cut out of them once the simple driver area shared them
    'RideSafety', 'RideSupport', 'RideOptionCard', 'rideLabels', 'useRideLive', 'rideOrders', 'rideDraft', 'rideAftercare',
    // DD249: what the ride screens gained before the rides open, and the pieces the bundler cut out with it
    'RideNow', 'RideHelpButton', 'RideHelpHere', 'RideNewPriceStep', 'RideNoNetwork', 'rideScreenState', 'rideSupport',
    'ajuda', 'caminho', 'espera']);
  // Include styles shipped only with lazy ride screens in the same 300 kB envelope.
  // Styles linked by index.html remain in the shell and CSS budgets.
  const mobilityAssets = new Set([...files.keys()].filter(file =>
    !initial.has(file) && (mobilityNames.has(chunkName(file)) || (chunkName(file) === 'journey' && file.endsWith('.css')))));
  // 2026-12-19. All three Plantoes entries (teams and household care), team
  // panels and optional QR tools measure ~91 KiB compressed. Page limits still
  // apply to every screen. Only the decoder itself needs more than 15 KiB.
  const shifts = new Set(['Plantoes', 'Escala', 'Ponto', 'Fechamento', 'Ausencias', 'Equipes', 'Trocas',
    'Comunicacao', 'Horarios', 'teamShifts', 'attendance', 'useShiftAction', 'shiftQr', 'jsQR']);
  const shiftAssets = new Set([...files.keys()].filter(file =>
    file.endsWith('.js') && !initial.has(file) && shifts.has(chunkName(file))));
  // Plan SC-02: the lexical search, its curated terms and the exits of an empty search, fetched on the first focus
  // of a search field (revision of 2026-12-21 in the header). Loaded by index.html they count as initial.
  const search = new Set(['lexicalSearch', 'intents', 'SearchFallback']);
  const searchAssets = new Set([...files.keys()].filter(file =>
    file.endsWith('.js') && !initial.has(file) && search.has(chunkName(file))));
  const lazy = [...files.keys()].filter(file => file.endsWith('.js') && !initial.has(file)
    && !isData(file) && !mapAssets.has(file) && chunkName(file) !== 'jsQR');
  const largest = lazy.reduce((best, file) => (files.get(file) > (files.get(best) ?? 0) ? file : best), '');
  const js = [...files.keys()].filter(file => file.endsWith('.js'));
  return {
    initial: sum(initial),
    home: sum(initial) + sum(named('Home').filter(file => !initial.has(file))) + sum(named('catalog').filter(file => !initial.has(file))),
    route: files.get(largest) ?? 0,
    catalog: sum(named('catalog')),
    // what a page pays for the rules of its area: the largest area, not the sum of the 44
    policies: Math.max(0, ...policyFiles.map(file => files.get(file))),
    policiesAll: sum(policyFiles),
    css: sum([...files.keys()].filter(file => file.endsWith('.css') && !mapAssets.has(file) && !themeAssets.has(file) && !mobilityAssets.has(file))),
    theme: sum(themeAssets),
    maps: sum(mapAssets),
    mobility: sum(mobilityAssets),
    shifts: sum(shiftAssets),
    busca: sum(searchAssets),
    allScripts: sum(js),
    // every script but the rules, which have their own two figures (the sum of all areas is not a download)
    total: sum(js.filter(file => !isPolicies(file) && !mapAssets.has(file) && !mobilityAssets.has(file) && !shiftAssets.has(file)
      && !searchAssets.has(file))),
    largestRoute: largest,
  };
};

/** One line per budget: `{ key, bytes, budget, over }`. */
export const evaluate = (summary, budgetsKb = BUDGETS_KB) =>
  Object.entries(budgetsKb).map(([key, kb]) => ({
    key,
    bytes: summary[key],
    budget: kb * 1024,
    over: summary[key] > kb * 1024,
  }));

const kb = bytes => `${(bytes / 1024).toFixed(1)} kB`;

const main = () => {
  const args = process.argv.slice(2);
  const dist = args.includes('--dist') ? args[args.indexOf('--dist') + 1] : 'dist';
  let summary;
  try {
    summary = summarize(measureDist(dist));
  } catch (error) {
    console.error(`[check:size] ${error instanceof Error ? error.message : error}`);
    process.exit(2);
  }
  const results = evaluate(summary);
  if (args.includes('--json')) {
    console.log(JSON.stringify({ summary, results }, null, 2));
  } else {
    console.log(`[check:size] tamanhos gzip de ${dist}/ contra o orçamento:`);
    for (const { key, bytes, budget, over } of results) {
      const extra = key === 'route' && summary.largestRoute ? ` (${chunkName(summary.largestRoute)})` : '';
      console.log(`  ${over ? 'ACIMA' : 'ok   '} ${LABELS[key].padEnd(46)} ${kb(bytes).padStart(10)} / ${kb(budget)}${extra}`);
    }
    console.log(`  inventário: todos os scripts, incluindo os grupos separados: ${kb(summary.allScripts)}`);
  }
  const over = results.filter(result => result.over);
  if (over.length > 0) {
    console.error(`[check:size] ${over.length} orçamento(s) estourado(s). Veja o que entrou no build; para subir o limite, mude BUDGETS_KB em scripts/check-bundle-size.mjs e explique no pull request.`);
    process.exit(1);
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
