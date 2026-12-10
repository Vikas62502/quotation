// @ts-nocheck
/**
 * =============================================================================
 * BACKEND — Visit meter vs site images + visitor geotag  (Nov 28 2026)
 * =============================================================================
 * Deploy: inventorybackend — restart API (bootstrap adds columns).
 * Mirror: inventorybackend/BACKEND_VISIT_METER_GEOTAG.ts
 *
 * Bug
 *   Meter image showed same as Site Images after complete/reload because
 *   GET fell back: meterImage || images[0], and visits.meterImage column
 *   was missing so complete could not persist a distinct meter URL.
 *
 * Fix
 *   1. Columns on visits: "meterImage", "geotagImage" VARCHAR(1000) NULL
 *      (sequelizeBootstrap ensureVisitMeterGeotagColumns)
 *   2. Never resolve meter/geotag from images[0]
 *   3. POST /visits/:id/upload field=meterImage|geotagImage|images|rowDiagramImage
 *      persists immediately on the visit row
 *   4. PATCH /visits/:id/complete accepts geotagImage / existingGeotagImage
 *
 * FE
 *   Complete Visit: Site Images, Row diagram, Meter image *, Geotag image *
 *   lib/api.ts uploadCompletionAsset + complete payload
 *
 * Acceptance
 *   [ ] Restart API
 *   [ ] Upload different site + meter → refresh → URLs differ
 *   [ ] Upload geotag → stored and shown separately
 *
 * -----------------------------------------------------------------------------
 * Update — Dec 10 2026: Admin Completion details openability (**§DE** / §100)
 * -----------------------------------------------------------------------------
 * Admin Details modal needs rowDiagramImage + geotagImage as **browser-openable**
 * https (presigned or CDN), not private S3 object URLs that 403 in <img>.
 * Full copy-paste: BACKEND_VISIT_COMPLETION_MEDIA_OPEN.ts
 * =============================================================================
 */
