/**
 * In-process stand-in for the subset of the ioredis API this app uses, selected with REDIS_URL=memory://.
 *
 * Meant for hosts that run exactly ONE API instance and have no Redis (e.g. Netlify Server on the Free
 * plan, max 1 instance): caches, rate limits, OTP throttles and short locks then behave exactly as with a
 * single Redis. Everything is lost on restart, which is fine for this data (nothing durable lives in Redis).
 * Do NOT use it with several instances — rate limits and cache invalidation would become per-instance.
 */

type Entry = { kind: 'string'; value: string; expiresAt: number | null } | { kind: 'set'; value: Set<string>; expiresAt: number | null };

type MultiResult = [Error | null, unknown][];

interface MultiChain {
  incr(key: string): MultiChain;
  expire(key: string, seconds: number, flag?: string): MultiChain;
  exec(): Promise<MultiResult>;
}

const THROTTLE_SCRIPT_MARKER = 'local blockDuration';
const COMPARE_AND_DELETE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

export class MemoryRedisClient {
  readonly options: { keyPrefix: string };
  readonly status = 'ready';
  private readonly data = new Map<string, Entry>();
  private sweeps = 0;

  constructor(keyPrefix = '') {
    this.options = { keyPrefix };
  }

  // ── plumbing ──────────────────────────────────────────────────────────────
  on(): this {
    return this;
  }
  async quit(): Promise<'OK'> {
    this.data.clear();
    return 'OK';
  }
  disconnect(): void {
    this.data.clear();
  }
  async ping(): Promise<'PONG'> {
    return 'PONG';
  }

  private k(key: string): string {
    return `${this.options.keyPrefix}${key}`;
  }

  private live(fullKey: string, now = Date.now()): Entry | undefined {
    const e = this.data.get(fullKey);
    if (!e) return undefined;
    if (e.expiresAt !== null && e.expiresAt <= now) {
      this.data.delete(fullKey);
      return undefined;
    }
    return e;
  }

  /** Occasionally drop expired keys so a long-running process doesn't accumulate them. */
  private maybeSweep(): void {
    if (++this.sweeps % 500 !== 0) return;
    const now = Date.now();
    for (const [key, e] of this.data) if (e.expiresAt !== null && e.expiresAt <= now) this.data.delete(key);
  }

  // ── strings ───────────────────────────────────────────────────────────────
  async get(key: string): Promise<string | null> {
    const e = this.live(this.k(key));
    return e && e.kind === 'string' ? e.value : null;
  }

  /** SET key value [EX s | PX ms] [NX] — returns 'OK', or null when NX blocked the write. */
  async set(key: string, value: string | number, ...args: (string | number)[]): Promise<'OK' | null> {
    this.maybeSweep();
    const full = this.k(key);
    let expiresAt: number | null = null;
    let nx = false;
    for (let i = 0; i < args.length; i++) {
      const flag = String(args[i]).toUpperCase();
      if (flag === 'EX') expiresAt = Date.now() + Number(args[++i]) * 1000;
      else if (flag === 'PX') expiresAt = Date.now() + Number(args[++i]);
      else if (flag === 'NX') nx = true;
    }
    if (nx && this.live(full)) return null;
    this.data.set(full, { kind: 'string', value: String(value), expiresAt });
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0;
    for (const key of keys) if (this.live(this.k(key)) && this.data.delete(this.k(key))) n++;
    return n;
  }

  async incr(key: string): Promise<number> {
    const full = this.k(key);
    const e = this.live(full);
    const next = (e && e.kind === 'string' ? Number(e.value) || 0 : 0) + 1;
    this.data.set(full, { kind: 'string', value: String(next), expiresAt: e?.expiresAt ?? null });
    return next;
  }

  async pexpire(key: string, ms: number, flag?: string): Promise<0 | 1> {
    const e = this.live(this.k(key));
    if (!e) return 0;
    if (flag?.toUpperCase() === 'NX' && e.expiresAt !== null) return 0;
    e.expiresAt = Date.now() + Number(ms);
    return 1;
  }

  async expire(key: string, seconds: number, flag?: string): Promise<0 | 1> {
    return this.pexpire(key, Number(seconds) * 1000, flag);
  }

  async pttl(key: string): Promise<number> {
    const e = this.live(this.k(key));
    if (!e) return -2;
    return e.expiresAt === null ? -1 : Math.max(0, e.expiresAt - Date.now());
  }

  async ttl(key: string): Promise<number> {
    const ms = await this.pttl(key);
    return ms < 0 ? ms : Math.ceil(ms / 1000);
  }

  // ── sets ──────────────────────────────────────────────────────────────────
  async sadd(key: string, ...members: string[]): Promise<number> {
    const full = this.k(key);
    let e = this.live(full);
    if (!e || e.kind !== 'set') {
      e = { kind: 'set', value: new Set<string>(), expiresAt: e?.expiresAt ?? null };
      this.data.set(full, e);
    }
    let added = 0;
    for (const m of members) if (!e.value.has(m)) (e.value.add(m), added++);
    return added;
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const e = this.live(this.k(key));
    if (!e || e.kind !== 'set') return 0;
    let removed = 0;
    for (const m of members) if (e.value.delete(m)) removed++;
    return removed;
  }

  // ── keyspace ──────────────────────────────────────────────────────────────
  /** SCAN cursor MATCH pattern COUNT n — single pass; returns fully prefixed keys like ioredis. */
  async scan(_cursor: string, ...args: (string | number)[]): Promise<[string, string[]]> {
    const i = args.findIndex((a) => String(a).toUpperCase() === 'MATCH');
    const re = globToRegExp(i >= 0 ? String(args[i + 1]) : '*');
    const now = Date.now();
    const keys = [...this.data.keys()].filter((key) => re.test(key) && this.live(key, now));
    return ['0', keys];
  }

  // ── transactions / scripts ────────────────────────────────────────────────
  multi(): MultiChain {
    const ops: (() => Promise<unknown>)[] = [];
    const chain: MultiChain = {
      incr: (key: string) => (ops.push(() => this.incr(key)), chain),
      expire: (key: string, s: number, flag?: string) => (ops.push(() => this.expire(key, s, flag)), chain),
      exec: async (): Promise<MultiResult> => {
        const out: MultiResult = [];
        for (const op of ops) out.push([null, await op()]); // single-threaded: runs atomically
        return out;
      },
    };
    return chain;
  }

  /** Supports the two Lua scripts the app uses (rate-limit window, compare-and-delete lock release). */
  async eval(script: string, numKeys: number, ...args: (string | number)[]): Promise<unknown> {
    const keys = args.slice(0, numKeys).map(String);
    const argv = args.slice(numKeys).map(String);
    if (script.includes(THROTTLE_SCRIPT_MARKER)) return this.throttle(keys[0]!, keys[1]!, Number(argv[0]), Number(argv[1]), Number(argv[2]));
    if (script.trim() === COMPARE_AND_DELETE) return (await this.get(keys[0]!)) === argv[0] ? this.del(keys[0]!) : 0;
    throw new Error('MemoryRedisClient: unsupported EVAL script');
  }

  private async throttle(hitKey: string, blockKey: string, ttl: number, limit: number, blockDuration: number): Promise<[number, number, number, number]> {
    const blockTtl = await this.pttl(blockKey);
    if (blockTtl > 0) return [Number((await this.get(hitKey)) ?? 0), await this.pttl(hitKey), 1, blockTtl];
    const hits = await this.incr(hitKey);
    if (hits === 1) await this.pexpire(hitKey, ttl);
    const pttl = await this.pttl(hitKey);
    if (hits > limit) {
      await this.set(blockKey, '1', 'PX', blockDuration);
      return [hits, pttl, 1, blockDuration];
    }
    return [hits, pttl, 0, 0];
  }
}
