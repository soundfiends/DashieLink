# DashieLink

DashieLink is a customised build of [PeakURL](https://github.com/PeakURL/PeakURL) (MIT).
It adds **multi-domain support**: one install serves several short domains,
each with its own links.

## What's different from PeakURL

| Area | Change |
| --- | --- |
| Domains | New `domains` table. The **platform domain** is always the Site URL host, which is where the dashboard runs. Extra domains are added in **Settings → Domains**. **Make default** picks the domain new links start on (every create flow, and API/imports with no domain); it's separate from the platform domain. The **New links** switch keeps a domain out of the pickers and rejects new links on it (422), while its existing links keep redirecting and can still be edited. The default can't be switched off, and at least one domain must stay on. Schema 20 adds `domains.is_link_default` and `domains.links_enabled`. |
| Links | Every link belongs to one domain (`urls.domain_id`). Short codes only need to be unique **per domain**, so `brand1.com/promo` and `brand2.com/promo` can point to different places. |
| Redirects | The domain is worked out from the request `Host` header. Unknown hosts fall back to the default domain. Cache keys include the domain. |
| Root URL | Each domain can have its own **root redirect URL** for visits to the bare domain. If it's empty, the global landing page setting applies. |
| Dashboard | `/dashboard`, `/login` and `code+` stats links on extra domains redirect to the default domain. |
| User access | Admins can limit non-admin users to specific domains (**Users → Edit → Short domains**). Users with no domains ticked can use every domain. Limited users only see, create, edit and get analytics for links on their domains. |
| UI | Domain picker on the create form and the edit drawer, a domain filter in the links list, and the domain shown under each short code. The picker and filter are hidden when there is only one domain. |
| API | `domain` (hostname or ID) is accepted on `POST /urls`, `POST /urls/bulk`, `PUT /urls/{id}` and `GET /urls?domain=`. Link payloads include `domain` and `domainId`. New endpoints: `GET/POST /domains`, `PUT/DELETE /domains/{id}`, `GET/PUT /users/{id}/domains`. |
| Import/export | The import accepts a `domain` column, plus Dub exports (`Short link`, `Destination URL`). The `Short link` value is split into domain and alias. Exports include `domain`. |
| Updates | One-click core updates are **disabled**, because a stock PeakURL package would overwrite these changes. To allow them anyway, add `define( 'DASHIELINK_ALLOW_CORE_UPDATES', true );` to `config.php`. |
| Tags | Coloured tags (like Dub) on every link, chosen in a searchable picker on the create form and edit drawer. **Settings → Tags** manages the shared list (name, 10 colours) and the **Require a tag on every link** switch (admins). Only admins and roles granted **Manage Tags** (Users → Manage Roles & Capabilities) can create, rename or delete tags; everyone else picks from the list. The required rule is enforced for the dashboard, imports and the API. Links list has a tag filter; exports include a `tags` column and imports accept one (Dub's `Tags` column too). API: `tagIds`/`tags` on link create/update, `GET /urls?tag=`, `GET/POST /tags`, `PUT/DELETE /tags/{id}`, `PUT /tags/settings`. |
| Region targeting | Each link can have location rules (country, optional state/region, optional city → destination URL). Rules are checked top to bottom; the first match wins, everyone else gets the main destination. Uses the local GeoLite2 City database (Settings → Location Data); state codes match MaxMind (VIC, NSW, QLD, …). Stored in `urls.geo_rules` (JSON); API field `geoRules`. Bots building social previews always get the main destination. For local testing only, start PHP with `DASHIELINK_GEO_TEST=1` and send `X-DashieLink-Geo: AU|VIC|Melbourne`. |
| Link builder | Create and edit use one Dub-style modal: destination, short link (domain + key, shuffle), tags, title, status (edit), QR code, and a **link preview that fills itself** from the destination page (`POST /urls/metadata`, fetched server-side with public-IP DNS pinning). Footer buttons/shortcuts: **U** UTM builder, **T** region targeting, **P** password, **E** expiration; **Cmd/Ctrl+Enter** saves; **C** on the links page opens a new link. UTM values are written into the destination URL and saved to the utm_* columns (now editable after creation). |
| Branding | Visible "PeakURL" text, logo, wordmark (Inter, SIL OFL) and default icons are DASHIE Link. Code identifiers, the `peakurl` text domain and PeakURL attribution/licence stay as they are. Swap `client/assets/logo/*.svg`, `server/public/default-*` and `client/components/shared/Logo/*` to change the artwork. |
| Schema | `DB_SCHEMA_VERSION` is 14 (12 = domains, 13 = tags, 14 = region targeting). The upgrade runs automatically on the first request after deploying. It adds the tables and column, swaps the unique indexes and assigns existing links to the default domain. |

Most of the code lives in `server/features/domains/` (`Registry`,
`Migration`, `Service`, `Controller`). The rest of the changes are small
and marked with `DashieLink:` comments, which you can find with
`git grep DashieLink`.

## Deploying to cPanel

1. Build the package: `npm ci && npm run release:build`. This produces
   `release/peakurl-<version>.zip`.
2. Upload the zip to the install folder in File Manager and extract it over
   the existing files. Keep `config.php` and `content/`.
3. Load any page. The database upgrade runs automatically. You can check it
   under Settings → Updates → Database Schema.
4. For each extra short domain:
   - In cPanel go to **Domains → Create a New Domain**. Untick "Share
     document root" only if you need to, because the domain **must use the
     same document root** as the main install.
   - Run **SSL/TLS Status → Run AutoSSL**.
   - In DashieLink go to **Settings → Domains → Add domain**.

## Link Health

**Settings → Link Health** (administrators):

- Overview of every active link: healthy, needs attention (broken), slow,
  not checked yet.
- **Check links now**: all links, links created in the last
  24h/7d/30d/90d, links not checked in 7 days, or only problem links. It runs
  in short batches from the page with a progress bar (works on any host),
  and can be stopped or resumed.
- **Needs attention**: broken and slow links with the reason, when they were
  checked and who created them, plus Recheck / Recheck all.
- **Automatic checks**: on/off, every 1h/6h/12h/day/week, and a time of day
  for daily/weekly (site timezone). This is the scheduler's
  `peakurl_link_health_check` job. For exact timing on cPanel, add a cron job
  running `bin/cron.php` every 5 minutes.
- **Alerts**: a banner on the Links page, and optional email (to listed
  addresses, or every administrator) when links newly break. Each problem is
  reported once until the link recovers. The `dashielink_link_health_alerts`
  job checks every 15 minutes, and after each bulk run.
- API: `GET /health/overview`, `GET /health/summary`, `PUT /health/schedule`,
  `PUT /health/alerts`, `POST /health/run`, `POST /health/run/next`,
  `DELETE /health/run`.

## Insights

**Management → Insights** shows how links are performing: clicks, visitors
and links clicked (vs the previous period), clicks over time, and ranked
breakdowns. These cover short links, destinations, folders, tags, team,
domains, referrers, UTM, countries, cities, continents, devices, browsers
and OS.

- Ranges: 24h, 7d, 30d, 90d, 12m, All, or **Custom** (any start and end
  date, with presets like Last month and This year). A single day is shown
  hour by hour; custom ranges compare against the same number of days
  immediately before.
- Click any row to filter the whole page by it (click again to remove).
  Range and filters are in the URL, so a view can be shared.
- Administrators see every link. Anyone else with View Analytics sees the
  links they created.
- API: `GET /api/v1/insights?range=30d&folder=…&country=AU…`, or
  `range=custom&from=2026-11-01&to=2026-11-30`

## Importing from Dub

**Tools → Import → From Dub** has two steps. Both can be re-run safely.

**1. Links** (Dub → Links → ⋮ → Export as CSV): uses the regular file importer and its review step.
- Brings in short link, destination, tags, created date and lifetime clicks (`urls.imported_clicks`).
- Existing links get their clicks, dates and tags updated. Destinations are never changed.
- Dub separates tags with commas, but show names contain commas too. Short pieces followed by an "X & Y" piece stay together, so "Beau, Cat & Woodsy, Triple M 1000" → "Beau, Cat & Woodsy" + "Triple M 1000". `|` and `;` always separate tags.

- **Shown as "Imported from Dub"** (schema 24, `urls.import_source`): the review step has *Show these links as created by* — *Imported from Dub* (default here) or *Me*. Imported links show a download badge instead of a person, and **Created by: Imported** filters them. Internally the link is still owned (`urls.user_id`) by whoever ran the import — that column is NOT NULL with a cascading foreign key in upstream PeakURL, so it's left alone. Re-running step 1 with *Update it* relabels links already imported by you. The generic File Upload page defaults to *Me* and labels with "file".

**2. Click history** (Dub → Events → date range → Download as CSV):
- **Reading:** the browser streams the CSV and posts batches of 1,000 to `POST /imports/dub-events` (admin only).
- **Each click becomes a real `clicks` row:** time converted from the export's time zone, country/city, device, browser, OS and referrer. The visitor is the IP plus device details.
- **Duplicates:** `clicks.external_id` = `dub:` + hash(Click ID + time) is unique. Overlapping files or a second run skip clicks already imported. Dub reuses a Click ID for quick repeat clicks and counts both, and so does this.
- **Skipped rows:** clicks on links not in DASHIE Link are listed (with a download). Visits to a bare domain (`listnr.link`) aren't link clicks and are skipped.
- **Totals never double count:** imported click rows raise `urls.imported_event_clicks`. Totals add `max(0, imported_clicks − imported_event_clicks)`, so a link's lifetime total stays the same, and the imported clicks add detail to Insights, charts and link analytics.

Schema 23 adds `clicks.external_id` (unique) and `urls.imported_event_clicks`.

## Manager role

Roles, from most to least access: **Administrator → Manager → Editor**.
Manager is created on upgrade and can be adjusted under Users → Manage Roles &
Capabilities ("Reset to Defaults" returns to these defaults):

- Everything an Editor can do, plus edit and permanently delete **anyone's**
  links, manage tags & brands, and manage their own API keys.
- **Create Users**: invite or add people. New users always start as Editors.
- **Edit Users**: edit names, emails, usernames and passwords, and resend
  invites, but only for users who can't manage users themselves (so not
  Administrators or other Managers).
- Cannot delete users, change roles, assign domains, or change site settings.
  Those stay with Administrators.

## Brands & folders

**Settings → Tags & Brands → Brands** lists brands (Hit Network `#1ececa`,
Triple M `#ffc20f`, LiSTNR `#10b981` are added on upgrade). Each brand is a
folder on the Links page and a colour.

- Give a tag a brand and it takes the brand's colour. Links with that tag are
  filed into the brand folder automatically (including existing unfiled links
  when you set the tag's brand).
- In the link builder, **Folder** follows the first branded tag; pick a folder
  to override it.
- Deleting a brand moves its links back to **Links** and leaves its tags
  without a brand.
- API: `folderId` on create/update (`""` = no folder; omit to file by tag),
  `?folder=<id>|none` on `GET /urls`, `POST/PUT/DELETE /brands`.

## User invites

**Users → Add User** defaults to **Email an invite**. The new user gets an
email with a link (valid 7 days) where they choose their own password; that
also verifies their email. Until then the row shows **Invite pending** with a
resend button (resending cancels the old link). Choose **Set a password now**
for the old behaviour.

Invites need outgoing email: configure **Settings → Email SMTP**. If sending
fails, the invite link is copied to your clipboard so you can send it yourself.

## Merging new PeakURL releases

**Never install a PeakURL update from Settings → Updates.** It replaces the
app's files with stock PeakURL and wipes out every DASHIE Link change. The update
banner is shown to administrators only and says so.

Bring each release in through Git instead:

```sh
git remote add upstream https://github.com/PeakURL/PeakURL.git   # once
git fetch upstream --tags
git checkout -B merge-peakurl-X.Y.Z origin/main
git merge vX.Y.Z            # resolve conflicts, keeping DashieLink: blocks
```

Open a PR and merge it with **Create a merge commit**, not Squash. A merge
commit records that the release is in DASHIE Link, so the next merge only
brings in what's new. A squash would replay the same conflicts every time.

Notes:
- If upstream raised `DB_SCHEMA_VERSION`, set DashieLink's to **upstream + 1**
  so the multi-domain migration runs again. It's idempotent.
- `.version` comes from upstream, so the app reports the PeakURL version it's built on.
- Files that usually conflict: `server/api/links.php` (public lookups and the
  link cache are scoped by domain: keys are `domainId|alias`),
  `server/core/auth/roles.php` (Manager role, extra capabilities) and
  `server/features/links/creator.php` (tags on create).
- After merging, check that the same alias on two domains redirects to
  separate destinations, including straight after an edit.

## Region routing analytics

Each click on a region-targeted link records which rule it matched
(`clicks.route_key`: `COUNTRY|REGION|city`, or `default`) and the URL the visitor
was sent to (`clicks.route_url`). Schema 21.

The link's **Location** tab shows a **Region routing** breakdown for the selected
period: every rule (including ones with no clicks yet), "Everyone else", and rules
that have since been changed or removed. Clicks recorded before schema 21 have no
route and are counted separately.

### Matching order and "nearby" cities

The **most specific** rule wins, whatever order the rules are listed in:
exact city → nearby city (closest first) → state → country → main destination.

City rules can include **nearby** visitors (within 10–200 km of the city).
The city's coordinates are looked up once when the rule is saved, from a bundled
list of Australian and New Zealand places
(`server/features/targeting/data/places-au-nz.php`, generated from
[GeoNames](https://www.geonames.org/), CC BY 4.0). The redirect compares them with
the visitor's approximate position from GeoLite2. Nearby matching ignores state
borders (Wodonga visitors can match an Albury rule). Mobile visitors are often
only located to the nearest capital, so state rules stay the safety net.

## Adding domains (cPanel connection)

**Settings → Domains → cPanel connection** stores a cPanel API token (encrypted
with the install's auth keys) plus the cPanel address and username. With it
connected, adding a domain:

1. parks it in cPanel as an alias of the main site (API 2 `Park::park`). cPanel
   also creates its DNS zone, so domains that use the hosting's nameservers
   (`ns1/ns2.syd5.hostingplatform.net.au`) work with no DNS changes;
2. starts AutoSSL (`SSL::start_autossl_check`);
3. checks DNS → cPanel → HTTPS and shows *Connected / Waiting for DNS / Points
   elsewhere / Getting certificate / Needs cPanel setup / Not responding*.

Domains whose DNS is managed elsewhere show the exact record to add (CNAME to
the platform domain, or A to the server IP for a bare domain) with **Copy
instructions**. The Settings page re-checks settling domains every 20 seconds,
and the `dashielink_domain_checks` job re-checks every domain every 6 hours.
Removing a domain unparks it from cPanel if DASHIE Link added it.

Create the token in cPanel → Security → Manage API Tokens (no expiry).
Schema 22 adds `domains.cpanel_managed`, `setup_json`, `checked_at`.

