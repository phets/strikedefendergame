/**
 * Moved to src/render/core/rendererInternals.ts (a video game: the look's foundation, read across src/render). Kept here only for
 * the sand table's and the shelf's files (src/ui/table, src/ui/shelf), whose imports their own lane moves; then this
 * file goes.
 *
 * @module
 */
export { collectingPipelines, gpuIdle, nextNodeFrame } from '../core/rendererInternals';
