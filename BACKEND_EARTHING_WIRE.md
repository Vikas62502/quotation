# Backend — Earthing wire brand + size on quotations

**Frontend (live):** Quotation product form → **Earthing Wire**. Default brand **JMP**, default size **As per Set**. The user can pick Polycab (or any brand) and 2mm / 4mm / 6mm / any size. After they change it, that string is what create, update, and GET must keep.  
**FE code:** `components/product-selection-form.tsx` · `lib/quotation-api-payload.ts` · `lib/quotation-proposal-document.ts`  
**BE repo:** `inventorybackend` · table `quotation_products`  
**Handoff:** §103 · REQUIRED §DH

---

## Must ship

| # | Deliverable | If missing |
|---|-------------|------------|
| **E1** | Columns `earthingWireSize` + `earthingWireBrand` (`STRING(100)`, nullable) | Save drops fields; edit reverts |
| **E2** | Create + update accept camelCase **and** snake_case | FE payload ignored |
| **E3** | GET quotation returns both on `products` | Form/PDF blank after reload |
| **E4** | Free-text allowed (no cable-catalog enum check) | Custom brand/size → 400 |
| **E5** | Update path persists the new string (e.g. `JMP` → `Polycab`, `As per Set` → `4mm`) | Choice snaps back after save |
| **E6** | Do not rewrite `JMP` to `Polycab`, or a chosen size back to `As per Set` | Proposal and reopen show the wrong wire |

---

## Allowed values (FE sends these strings)

### `earthingWireSize`
| Value | Notes |
|-------|--------|
| `As per Set` | Default when the user does not change size. Also accept `As per the set` and echo it back as stored |
| `2mm` / `4mm` / `6mm` | Presets |
| any other string | Custom (e.g. `8mm`, `10 mm`) |

### `earthingWireBrand`
| Value | Notes |
|-------|--------|
| `JMP` | Default when the user does not change brand |
| `Polycab` / `Havells` / `KEI` / `Finolex` | Presets |
| `As per Set` | Only if the user explicitly picks that option |
| any other string | Custom |

---

## API contract

### Create / update (body excerpt)

The live save is:

```http
PATCH /api/quotations/:id/products
Content-Type: application/json

{ "products": { ...earthing fields below, plus the rest of the product row } }
```

Also accept the same fields on `POST /api/quotations`, `PUT /api/quotations/:id`, and `PATCH /api/quotations/:id`.

FE sends **both** camelCase and snake_case. Read either. Store one string. Do not drop unknown keys. Do not map `JMP` to `Polycab`. Do not run these through the AC/DC cable catalog enum. A catalog 400 on `Polycab` or `2mm` is the bug.

Default (user left the dropdowns):

```json
{
  "products": {
    "earthingWireBrand": "JMP",
    "earthingWireSize": "As per Set"
  }
}
```

After the user changes brand and size:

```json
{
  "products": {
    "earthingWireBrand": "Polycab",
    "earthing_wire_brand": "Polycab",
    "earthingWireSize": "2mm",
    "earthing_wire_size": "2mm"
  }
}
```

### GET response

`GET /api/quotations/:id` and the admin quotation list must echo the stored strings on `products`:

```json
{
  "products": {
    "earthingWireBrand": "Polycab",
    "earthing_wire_brand": "Polycab",
    "earthingWireSize": "2mm",
    "earthing_wire_size": "2mm"
  }
}
```

A refresh of that quotation must not come back as `JMP` + `As per Set`. That is what the form shows today when these keys are missing or overwritten on `PATCH /quotations/:id/products`. Missing brand on an old row may be returned as `JMP`. Missing size may be returned as `As per Set`. A row that was saved as Polycab / 2mm is not missing.

---

## Migrations (already in inventorybackend)

```bash
cd inventorybackend
npx sequelize-cli db:migrate
```

| File | Column |
|------|--------|
| `database/migrations/20260817140000-add-earthing-wire-size-to-quotation-products.js` | `earthingWireSize` |
| `database/migrations/20260817150000-add-earthing-wire-brand-to-quotation-products.js` | `earthingWireBrand` |

Also wired in:

- `models/QuotationProduct.ts`
- `validations/quotationValidations.ts`
- `utils/quotationProductPdfDisplay.ts` (`QUOTATION_PRODUCT_COLUMN_KEYS`)
- `utils/quotationApiJson.ts` (GET mapper)
- `controllers/quotationController.ts` (create)
- `controllers/workflowController.ts`

---

## Optional

`systemConfigs[].earthingWireBrand` / `earthingWireSize` on pricing tables — when absent, FE uses **JMP** + **As per Set**. A saved quotation value wins over that default.

---

## QA

- [ ] Migrate DB on staging/prod
- [ ] New quotation with no earthing change → GET `earthingWireBrand` `JMP`, `earthingWireSize` `As per Set`
- [ ] Create with brand `Polycab`, size `4mm` → GET returns both, not JMP
- [ ] Edit `JMP` / `As per Set` → `Polycab` / `2mm` → `PATCH /quotations/:id/products` → refresh → GET stays `Polycab` / `2mm`
- [ ] Custom brand + custom size (`8mm`) → 200, no catalog error
- [ ] Do not replace `JMP` with `Polycab` in the stored products or the PDF payload
