# Roomorah SEO Growth & Google Search Console Guide

## 1. Indexable URL Structure

- **Marketplace Discovery**: `/pgs`
- **City Landing Pages** (indexable only when genuine published listings exist):
  - `/pgs/in/:stateSlug/:citySlug` (e.g. `/pgs/in/tamil-nadu/chennai`)
- **Locality / Landmark Landing Pages**:
  - `/pgs/in/:stateSlug/:citySlug/:localitySlug` (e.g. `/pgs/in/tamil-nadu/chennai/thoraipakkam`)
- **Individual Published PG Pages**:
  - `/pg/:stateSlug/:citySlug/:localitySlug/:listingSlug` (e.g. `/pg/tamil-nadu/chennai/thoraipakkam/example-pg`)
- **Acquisition Pages**:
  - `/for-pg-owners`
  - `/for-tenants`

Unpublished, draft, rejected, and suspended listings return `404` on public APIs and emit `noindex, nofollow` in page metadata.

## 2. Dynamic Sitemap Feed & Robots

- Static core routes are maintained in `apps/web/public/sitemap.xml`.
- Live published PG, city, and locality entries are served dynamically by the API at:
  - `GET /api/v1/marketplace/sitemap`
- `apps/web/public/robots.txt` declares the canonical `Sitemap: https://roomorah.in/sitemap.xml` directive.

## 3. Google Search Console Verification Steps

1. Open Google Search Console (`https://search.google.com/search-console`).
2. Add your Cloudflare Pages production property (`https://roomorah.in` or `<project>.pages.dev`).
3. Choose **HTML tag** verification (add the `google-site-verification` meta tag in `apps/web/index.html`) or DNS TXT verification in Cloudflare DNS.
4. Submit `sitemap.xml` and inspect live `/pg/...` pages using **URL Inspection** before expecting search engine indexing. Do not assume ranking outcomes without verified Search Console indexing data.
