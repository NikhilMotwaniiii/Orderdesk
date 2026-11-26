// Test infrastructure only. This is never imported by the production application.
// Used solely when this Windows sandbox cannot start a Redis process.
export class RateLimitDouble {
  isReady = true;
  private counters = new Map<string, { value: number; expires: number }>();
  on() {
    return this;
  }
  async connect() {
    return this;
  }
  async quit() {
    return 'OK';
  }
  async ping() {
    return 'PONG';
  }
  async flushDb() {
    this.counters.clear();
    return 'OK';
  }
  async eval(_script: string, { keys, arguments: args }: { keys: string[]; arguments: string[] }) {
    const key = keys[0]!,
      duration = Number(args[0]);
    let entry = this.counters.get(key);
    if (!entry || entry.expires <= Date.now()) {
      entry = { value: 0, expires: Date.now() + duration * 1000 };
      this.counters.set(key, entry);
    }
    entry.value++;
    return [entry.value, Math.ceil((entry.expires - Date.now()) / 1000)];
  }
}
