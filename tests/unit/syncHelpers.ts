// Shared by the sync engine tests: hand-driven timers and document visibility.

/** Timers the test advances by hand, so nothing depends on real time. */
export class ManualTimers {
  now = Date.parse('2027-01-05T10:00:00.000Z');
  private tasks: { id: number; at: number; fn: () => void; every?: number }[] = [];
  private nextId = 1;
  setTimeout = (fn: () => void, ms: number) => this.add(fn, ms);
  setInterval = (fn: () => void, ms: number) => this.add(fn, ms, ms);
  clearTimeout = (id: unknown) => void (this.tasks = this.tasks.filter((t) => t.id !== id));
  clearInterval = this.clearTimeout;
  get pending() {
    return this.tasks.length;
  }
  private add(fn: () => void, ms: number, every?: number) {
    const id = this.nextId++;
    this.tasks.push({ id, at: this.now + ms, fn, every });
    return id;
  }
  /** Moves time forward, running every task that falls due. */
  async advance(ms: number) {
    const end = this.now + ms;
    for (;;) {
      const due = this.tasks.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.now = due.at;
      if (due.every) due.at += due.every;
      else this.tasks = this.tasks.filter((t) => t !== due);
      due.fn();
      await settle();
    }
    this.now = end;
    await settle();
  }
}

/** Lets IndexedDB, Dexie's liveQuery and the engine's promises run. */
export async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

export class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
  setVisibility(value: DocumentVisibilityState) {
    this.visibilityState = value;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}
