# Changelog

All notable changes to Easelkeep are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).
Each release on GitHub also carries a build number (the CI run that produced it), shown in **Settings → About**.

## [Unreleased]

## [1.0.1] - 2026-12-12

Consignment-law accuracy. 21 of the 31 state entries were checked against the official statute text published by each state, and the agreement now describes each state's protection precisely.

### Fixed
- **New York:** the citation is § 12.01 alone; § 12.03 concerns seizure at exhibitions, not consignment.
- **Florida:** the work is protected by a priority over the gallery's creditors, not as trust property; only the sale proceeds are held in trust. The act runs to § 686.506 and excludes works priced at $100 or less.
- **New Jersey:** the act has no trust language. It protects the work itself (not the proceeds) from the gallery's creditors only if the work is marked as consigned, the creditors know the gallery sells others' work, or a UCC filing is made. Agreements for New Jersey galleries now require a consignment sign on each work.
- **Montana:** sale proceeds are held in trust, and the written agreement must be renewed at least every three years. The agreement now says so.
- **Idaho:** the three-year written renewal the statute requires is now a term of the agreement.
- **Alaska, Iowa and Minnesota:** a writing is needed to waive protections rather than for the agreement itself. **Missouri:** a written contract is required.
- **Arizona:** the gallery must pay the artist monthly. **Massachusetts:** late payment adds interest, costs and fees, and treble damages after 180 days.
- **Texas, Colorado and Ohio:** clarified notes (Texas also covers pottery, weaving, quilts and sound recordings; Colorado makes the gallery strictly liable for loss).

### Added
- Every state entry records whether and when it was checked against official text, and links to that page.
- For the ten states that could not be checked (Arkansas, California, Connecticut, Georgia, Illinois, New Hampshire, New Mexico, Pennsylvania, Tennessee, Wisconsin), the consign dialog, the place page and the printed agreement show a caution to confirm the citation.

## [1.0.0] - 2026-12-10

The first release.

### Inventory
- Photograph a piece and Easelkeep starts the record: drop photos on the window, pick them, or save them into the library’s `inbox/` folder from your phone. Title, medium, size, edition, year and price are read from the file name, the date from the photo’s EXIF data, and the piece’s dominant colours from the image.
- Unique works and editions: every impression and artist’s proof is tracked on its own, with an edition grid that shows at a glance which numbers are in the studio, out, or sold.
- Price history for every work, with a small chart on the work page.
- Studio and storage locations; move, reserve, gift or write off a piece with a note.

### Consignment
- Consign a batch in two taps: select works, choose the gallery, press **Consign & print**.
- A consignment agreement that cites the gallery’s state art-consignment statute (31 states covered, with a sound true-consignment clause everywhere else) and a receipt and schedule of works for the gallery to sign.
- Days out per place, term end dates, returns, and automatic closing once every piece is sold or back.

### Sales and payments
- Record sales through a gallery or from the studio; commission, the artist’s share and the payment due date are worked out for you.
- A home screen with what is out at each place, for how many days, and what each gallery owes, including overdue amounts.
- Polite payment reminders in three tones (friendly, follow-up, firm), grouped per gallery and opened in your email app.
- A certificate of authenticity (with a verification code) and a provenance record for every sale.

### Your files, your computer
- Everything lives in one ordinary folder: an SQLite database, your photos, and every PDF, plus daily database backups.
- Optional sync through a folder you already sync (Dropbox, iCloud Drive, OneDrive, Syncthing…) using safe snapshots with conflict detection.
- CSV and JSON exports.
- Light and dark appearance.
- A browser demo with sample data.

[Unreleased]: https://github.com/lobojoel2003/Easelkeep/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/lobojoel2003/Easelkeep/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/lobojoel2003/Easelkeep/releases/tag/v1.0.0
