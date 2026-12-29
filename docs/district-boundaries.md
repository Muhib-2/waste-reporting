# District boundaries

## Dataset
| Item | Value |
|---|---|
| Name | geoBoundaries gbOpen, Malaysia, ADM2 (districts) |
| Boundary ID | MYS-ADM2-92858781 |
| Year represented | 2020 (build date of the snapshot used: Nov 02, 2026, as reported by the geoBoundaries API) |
| Original source | citypopulation.de (via geoBoundaries) |
| Licence | Creative Commons Attribution 3.0 (credit "geoBoundaries / citypopulation.de" is required) |
| File in this repo | `backend/src/data/kedah-districts.geojson` (12 Kedah districts only, coordinates rounded to 5 decimals, about 67 KB; the same metadata is stored inside the file) |

## How it is used (`backend/src/lib/geo.js`, `backend/src/lib/districts.js`)
1. The pin must be inside Kedah's rectangle (unchanged).
2. **Detection:** point-in-polygon on the 12 polygons. A pin that is in no polygon but within 1,000 m of one (coast and generalisation gaps) takes that district. Anything else is "outside Kedah" (this correctly rejects Penang, Perlis, Perak, Thailand and sea points that lie inside the rectangle).
3. **Validation on `POST /api/reports`:** a district chosen by the client must contain the pin or have its border within **500 m** of it. The distance is measured to the chosen district's own polygon, so a district that is not next to the pin can never be selected, and the tolerance does not chain.
4. **Fallback:** if the data file cannot be loaded, the old "nearest main town / 4 nearest" rule is used and an error is logged.
The address hint and state sent by the browser are no longer used when the boundary data is available.

## Checks that were run (see `backend/test/unit/geo.test.js`, `backend/test/integration/districtDetect.test.js`)
- All 12 main towns fall inside their own polygon and no other.
- 0 overlaps on a 0.01-degree grid over the Kedah rectangle.
- Outside Kedah: Kuala Lumpur, Bangkok, George Town, Kangar and open sea are in no district.
- On Kota Setar pins, no non-adjacent district ever came within 500 m; adjacent ones did.
- Border behaviour through the API: a Kota Setar pin 200 m and 350 m from Pokok Sena may be corrected to Pokok Sena; at 800 m and 1,500 m it is refused; Kulim, Langkawi, Baling, Sik and Kubang Pasu are refused for the same pin.

## Known limitations
- The polygons are generalised (3,356 vertices for 12 districts) and from 2020. They are not JUPEM survey data. Street-level accuracy near borders and coastlines is not verified.
- The tolerances (500 m, 1,000 m) are design choices, not measured accuracy figures.
- District names are matched to the `areas` table by name; renaming a district in the database without updating the file would silently disable its polygon for that district.
- A pin inside the Kedah rectangle but in no polygon and over 1 km from any district is refused even if it is a real coastal Kedah address.
