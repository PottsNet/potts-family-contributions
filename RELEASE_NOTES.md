# Potts Family Contributions 0.9.0-beta.4

This beta fixes first-install database handling on MySQL and MariaDB. Missing tables are created without interrupting webtrees' database transaction, while existing tables and contributions are retained.

Verified using official webtrees 2.2.7 and 2.2.8 with SQLite and webtrees 2.2.8 with MariaDB 10.11. Browser tests cover submission, invalid attachment rejection, private target rejection, guest and member review denial, cross-tree isolation and manager-only attachment download and review.

Before enabling attachments on a new installation, ensure the web server blocks direct HTTP access to the standard webtrees data directory. This remains a beta while further installation and feature testing continues.
