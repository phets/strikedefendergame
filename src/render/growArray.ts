/**
 * A typed array that grows as numbers are pushed (a video game; the world built behind the sand table, 2026-12-01):
 * the houses' merged shapes were pushed into plain arrays, a number at a time, which grew by copying on the JavaScript
 * heap (some 1.3 GB of the world build's garbage). This one keeps its numbers in one typed buffer, doubled when full,
 * outside that heap, and is handed out once, trimmed.
 *
 * @module
 */

/** A typed array kind that may grow. */
type Kind = Float32ArrayConstructor | Uint32ArrayConstructor;

/** A growing typed array of kind `K`: pushed a few numbers at a time (no argument array a call), read once by `done`. */
export class GrowArray<K extends Kind> {
  private a: InstanceType<K>;
  /** How many numbers it holds. */
  length = 0;
  constructor(private readonly kind: K, room = 1 << 14) { this.a = new kind(room) as InstanceType<K>; }
  /** Room for `more` numbers more. */
  private room(more: number): void {
    if (this.length + more <= this.a.length) return;
    let size = this.a.length * 2;
    while (size < this.length + more) size *= 2;
    const b = new this.kind(size) as InstanceType<K>;
    b.set(this.a.subarray(0, this.length));
    this.a = b;
  }
  /** Pushes `x`, `y`. */
  push2(x: number, y: number): void { this.room(2); const a = this.a, n = this.length; a[n] = x; a[n + 1] = y; this.length = n + 2; }
  /** Pushes `x`, `y`, `z`. */
  push3(x: number, y: number, z: number): void { this.room(3); const a = this.a, n = this.length; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.length = n + 3; }
  /** Pushes `x`, `y`, `z`, `w`. */
  push4(x: number, y: number, z: number, w: number): void { this.room(4); const a = this.a, n = this.length; a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = w; this.length = n + 4; }
  /** Its numbers, trimmed to its length (a copy: the buffer it grew in is let go). */
  done(): InstanceType<K> { return this.a.slice(0, this.length) as InstanceType<K>; }
}
