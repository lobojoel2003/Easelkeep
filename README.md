<div align="center">

<img src="assets/icon.svg" width="96" height="96" alt="Easelkeep icon">

# Easelkeep

**Inventory, consignment and unpaid-sale tracking for artists.**
Know where every piece is, which edition numbers are sold, and which gallery still owes you — with the paperwork that protects you.
Everything stays on your computer as plain files.

[![CI](https://github.com/lobojoel2003/Easelkeep/actions/workflows/ci.yml/badge.svg)](https://github.com/lobojoel2003/Easelkeep/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/lobojoel2003/Easelkeep?label=release&color=b5472b)](https://github.com/lobojoel2003/Easelkeep/releases/latest)
[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0--or--later-2f4a6d)](LICENSE)
![Platforms](https://img.shields.io/badge/macOS%20·%20Windows%20·%20Linux-desktop-3e7b53)

[**Download**](https://github.com/lobojoel2003/Easelkeep/releases/latest) · [**Try the demo**](https://lobojoel2003.github.io/Easelkeep/) · [What it does](#what-it-does) · [Consignment law](#your-states-consignment-law) · [Your files](#your-files-stay-yours) · [Build from source](#build-from-source) · [Changelog](CHANGELOG.md)

<img src="docs/images/home.png" alt="Easelkeep's home screen: pieces out at each gallery with days out, amounts owed and overdue, and new records from photos" width="100%">

</div>

## Why

Working painters, printmakers, ceramicists and photographers have pieces spread across galleries, shops, juried shows and storage. It is easy to lose track of what is where, which edition numbers are sold, and which gallery still owes you for a sale. When a gallery closes, artists without a written consignment record can struggle to get their work or their money back.

[FindLaw counts 32 states](https://www.findlaw.com/smallbusiness/intellectual-property/laws-governing-art-consignment.html) with art-consignment laws that keep consigned work out of reach of a gallery's creditors, and many of them only protect you if there is a written agreement. The best-known tool, [Artwork Archive](https://www.artworkarchive.com/pricing), costs $9–$36 a month and keeps your records on its servers. Easelkeep is free, open source, and works entirely on your own computer.

## What it does

### Photograph a piece, get a record

Drop photos onto the window (or save them into the library's `inbox` folder straight from your phone) and each one becomes a record. Easelkeep reads what it can:

| From                                                                  | It fills in                                                                      |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| The file name — `Blue Heron - oil on canvas - 24x36 - 2024 $1800.jpg` | title, medium, category, size (in or cm), year, edition (`3-25`, `ed 50`), price |
| The camera's EXIF data                                                | the date the photo was taken, the camera, and the right way up                   |
| The image itself                                                      | an upright display copy, a thumbnail, and the piece's dominant colours           |

New records are flagged for a quick look, so nothing slips in unchecked. HEIC photos from iPhones import on macOS.

<img src="docs/images/inventory.png" alt="The inventory: a grid of works with status, location, price and edition progress" width="100%">

### Editions, impression by impression

Prints, photographs and casts are tracked one impression at a time, artist's proofs included. The edition grid shows at a glance which numbers are in the studio, out on consignment, reserved or sold — and where each one is. Every price change is kept, with a small history chart.

<img src="docs/images/work.png" alt="A linocut edition of 25 plus 2 artist's proofs, each number coloured by status, with price history" width="100%">

### Consign a batch in two taps

Select the works, choose the gallery, press **Consign & print**. Easelkeep picks the next available impression of each edition, fills the terms from the gallery's usual commission and payment period, and prints:

- a **consignment agreement** citing the gallery's state consignment statute — trust property, trust funds, protection from creditors, payment within _N_ days, care and insurance, copyright, return of work; and
- a **receipt and schedule of works** with thumbnails, retail prices and your share, for the gallery to sign when it takes the work.

<img src="docs/images/consign.png" alt="The consign dialog: three works going to Harbor Light Gallery, with Washington's consignment law explained" width="100%">

<img src="docs/images/paperwork.png" alt="A printed consignment agreement, receipt and certificate of authenticity" width="100%">

### See who owes you, and ask nicely

The home screen shows what is out at each place and for how many days, what each gallery owes you, and what is overdue under its agreement. One click drafts a reminder — friendly, follow-up or firm — listing every unpaid sale at that gallery, and opens it in your email app. The firm version quotes your state's trust-funds rule where one applies.

<img src="docs/images/reminder.png" alt="A polite payment reminder drafted for an overdue gallery" width="100%">

### Certificates and provenance on every sale

Record a sale and Easelkeep works out the commission, your share and the payment due date, and prints a **certificate of authenticity** (with a verification code you can quote) and a **provenance record** built from the piece's history: created, consigned, exhibited, returned, sold.

<img src="docs/images/home-dark.png" alt="Easelkeep in dark mode" width="100%">

## Your state's consignment law

Easelkeep includes a table of [31 state artist-consignment statutes](src/law/states.ts) — citation, how the law protects the work (trust, bailment, priority or exemption from the gallery's creditors), whether proceeds are held in trust, whether a written agreement is required, and any statutory payment deadline. The agreement cites the statute for the state the gallery is in, adds any term the statute makes a condition of its protection (such as New Jersey's consignment sign, or the three-year renewal in Idaho and Montana), and explains the law in a note both parties can read. Where no statute was found (including Hawaii and Louisiana, which appear on some published lists), the agreement spells out a true consignment instead and suggests a UCC-1 filing for valuable work.

**21 of the 31 entries were checked against the official statute text** published by the state on December 12, 2026: Alaska, Arizona, Colorado, Florida, Idaho, Iowa, Kentucky, Maryland, Massachusetts, Michigan, Minnesota, Missouri, Montana, New Jersey, New York, North Carolina, Ohio, Oregon, Rhode Island, Texas and Washington. The other ten (Arkansas, California, Connecticut, Georgia, Illinois, New Hampshire, New Mexico, Pennsylvania, Tennessee and Wisconsin) publish their codes only through LexisNexis or on sites that refused automated access, so Easelkeep shows a caution for them in the app and on the printed agreement until someone confirms them.

<img src="docs/images/place.png" alt="A gallery's page in Easelkeep: works there now, contact details, and Washington's consignment law with the date it was checked against the official statute text" width="100%">

> **Not legal advice.** Easelkeep cites statutes; it does not interpret them, and laws change. Confirm the current text, or ask a lawyer — many states have Volunteer Lawyers for the Arts. Found an error? [Open a law correction](https://github.com/lobojoel2003/Easelkeep/issues/new?template=law_correction.yml).

## Your files stay yours

There is no account and no server. Your library is an ordinary folder (by default `Documents/Easelkeep Library`):

```text
Easelkeep Library/
├── easelkeep.sqlite   inventory, places, consignments, sales — a standard SQLite database
├── images/            your original photos, display copies and thumbnails
├── documents/         every agreement, receipt, certificate and provenance record (PDF)
├── exports/           spreadsheets you export (CSV) and complete JSON exports
├── inbox/             drop photos here and each becomes a new record
└── backups/           a copy of the database for each of the last 14 days you used it
```

**Sync through your own cloud folder.** Point Easelkeep at a folder you already sync — Dropbox, iCloud Drive, OneDrive, Google Drive, Syncthing, a USB stick — and it copies a consistent snapshot of your library there and picks up changes made on your other computers. It never shares the live database file (that is how SQLite files get corrupted), keeps a backup before every pull, and stops to ask if both computers changed since the last sync.

**Export any time** to CSV (inventory, sales) or a complete JSON file.

## Download

Get the installer for your computer from the [latest release](https://github.com/lobojoel2003/Easelkeep/releases/latest):

| System               | File                                          |
| -------------------- | --------------------------------------------- |
| macOS, Apple silicon | `Easelkeep_<version>_aarch64.dmg`             |
| macOS, Intel         | `Easelkeep_<version>_x64.dmg`                 |
| Windows 10 and 11    | `Easelkeep_<version>_x64-setup.exe` or `.msi` |
| Linux                | `.AppImage`, `.deb` or `.rpm`                 |

The builds are not code-signed yet. On macOS, right-click Easelkeep and choose **Open** the first time; on Windows, choose **More info → Run anyway**. Each release lists SHA-256 checksums in `SHA256SUMS.txt`.

**Try it without installing:** the [browser demo](https://lobojoel2003.github.io/Easelkeep/) runs the full app with a fictional studio’s sample data. Nothing is uploaded or saved: it lives in your browser tab and resets when you reload.

## Build from source

You need [Node.js](https://nodejs.org) 20+ and [Rust](https://rustup.rs) (stable), plus the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system (on Debian/Ubuntu: `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev patchelf`).

```bash
git clone https://github.com/lobojoel2003/Easelkeep.git
cd Easelkeep
npm ci
```

```bash
npm run app:dev      # the desktop app, with hot reload
```

```bash
npm run app:build    # installers for this computer, in target/release/bundle/
```

```bash
npm run dev:demo     # the browser demo with sample data, at http://localhost:1420
```

### Checks

```bash
npm run lint && npm run typecheck && npm test       # front end and domain logic (Vitest)
```

```bash
npm run test:e2e                                    # the real UI, end to end (Playwright)
```

```bash
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace
```

### How it is built

| Part                  | What                                                                                                                                 | Where                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| Desktop shell         | [Tauri 2](https://tauri.app) — small native app, system webview                                                                      | `src-tauri/`                       |
| Storage, photos, sync | Rust: SQLite ([rusqlite](https://github.com/rusqlite/rusqlite)), image import with EXIF and palette extraction, folder sync, backups | `crates/easelkeep-core/`           |
| Domain logic          | TypeScript: schema migrations, works and editions, consignments, sales, reminders, exports                                           | `src/domain/`, `src/db/`           |
| Paperwork             | PDF templates drawn with [pdf-lib](https://pdf-lib.js.org)                                                                           | `src/pdf/`                         |
| Consignment law       | State statute table                                                                                                                  | `src/law/states.ts`                |
| Interface             | React                                                                                                                                | `src/ui/`                          |
| Browser demo          | The same app on an in-memory SQLite ([sql.js](https://sql.js.org)) with generated artwork                                            | `src/platform/web.ts`, `src/demo/` |

The schema and every query live in TypeScript so the desktop app, the browser demo and the tests run the same code; Rust provides a small, safe SQL bridge (read-only queries, atomic write batches) and everything that touches the disk, confined to the library folder.

## Versions and releases

Easelkeep uses [Semantic Versioning](https://semver.org). Every release is a `vX.Y.Z` tag; each build also carries a **build number** (the CI run that produced it) and its commit, shown in **Settings → About** and on the release page. `npm run version:bump <major|minor|patch>` updates every manifest at once and opens a changelog section; pushing the tag builds and publishes the release. See [CONTRIBUTING.md](CONTRIBUTING.md#releasing).

## Contributing

Bug reports, ideas and corrections to the consignment-law table are very welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

Easelkeep is free software: you can redistribute it and/or modify it under the terms of the [GNU General Public License](LICENSE) as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

The sample artworks in the demo and in these screenshots are generated by code in `src/demo/art.ts`; the artist, galleries and buyers in them are fictional.
