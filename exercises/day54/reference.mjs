/** Practice reference: stable min-heap. Not used by the application. */
export class MinQueue {
  #heap = [];
  #nextOrder = 0;

  push(id, priority) {
    if (!Number.isFinite(priority)) throw new TypeError('Priority must be finite');
    const item = { id, priority, order: this.#nextOrder++ };
    let index = this.#heap.push(item) - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!before(this.#heap[index], this.#heap[parent])) break;
      this.#swap(index, parent);
      index = parent;
    }
  }

  pop() {
    if (!this.#heap.length) return undefined;
    const result = this.#heap[0], last = this.#heap.pop();
    if (this.#heap.length) {
      this.#heap[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1, right = left + 1;
        if (left >= this.#heap.length) break;
        const best = right < this.#heap.length && before(this.#heap[right], this.#heap[left]) ? right : left;
        if (!before(this.#heap[best], this.#heap[index])) break;
        this.#swap(index, best);
        index = best;
      }
    }
    return { id: result.id, priority: result.priority };
  }

  #swap(a, b) { [this.#heap[a], this.#heap[b]] = [this.#heap[b], this.#heap[a]]; }
}

const before = (a, b) => a.priority < b.priority || (a.priority === b.priority && a.order < b.order);

/** Input is validated at the scope/transport boundary; never mix two warehouses. */
export function reduceCursor(state, action, limit = 200) {
  if (state.resync && action.type !== 'snapshot') return state;
  if (action.type === 'snapshot' && action.watermark < state.after) return state;
  let after = action.type === 'snapshot' ? action.watermark : state.after;
  const pending = new Set([...state.pending, ...(action.type === 'events' ? action.seqs : [])]
    .filter((seq) => seq > after));
  while (pending.delete(after + 1)) after++;
  // Discard overflowed buffer, not confirmed progress; wait for a full snapshot.
  if (pending.size > limit) return { after, pending: [], resync: true };
  return { after, pending: [...pending].sort((a, b) => a - b), resync: false };
}
