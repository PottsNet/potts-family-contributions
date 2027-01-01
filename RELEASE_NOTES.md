# Potts Family Contributions 0.9.0

First regular release for webtrees 2.2.x. Visitors and relatives may submit corrections, family information, media identifications and optional evidence for a tree manager to review without direct GEDCOM editing access.

- Includes the first-install MySQL/MariaDB transaction fix from beta.4.
- Notifications are generic alerts with a manager-inbox link; acknowledgements sent to submitted email addresses do not identify any genealogy record or contribution contents.
- Attachment uploads and contributor acknowledgements default to disabled until enabled in module settings. Previously saved choices remain in effect.
- Existing records, reviewed contributions, attachments and settings are retained. No database schema changes or automatic genealogy/media changes.

Compatibility: PHP 8.3+, webtrees 2.2.x. Regression suites cover official webtrees 2.2.7 and 2.2.8 with SQLite, and 2.2.8 with MariaDB 10.11. They exercise fresh installation, submission and invalid MIME rejection, hidden target denial, guest/member and cross-tree access denial, manager review and protected file download.

Installation: extract the installation ZIP to `modules_v4/potts_family_contributions/`. Before enabling attachments, verify direct HTTP access to the webtrees data directory is blocked. Back up the previous module folder and preserve the data directory and contribution tables on upgrade.
