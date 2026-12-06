/**
 * The look trial's step 3: the roads and every hard edge by distance fields (tools/bake/edges.ts,
 * src/render/ground/hardEdges.ts), the river at its true width, the gateways' bare soil, on the fields under the
 * proof's light (patchPage.ts).
 *
 * @module
 */
import { startPatchPage } from './patchPage';

startPatchPage({ fields: true, sun: true, edges: true });
