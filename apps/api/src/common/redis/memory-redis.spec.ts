import { MemoryRedisClient } from './memory-redis.js';

const COMPARE_AND_DELETE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

describe('MemoryRedisClient (REDIS_URL=memory://)', () => {
  afterEach(() => vi.useRealTimers());

  it('SET with NX/EX/PX, GET, DEL and TTL behave like Redis', async () => {
    vi.useFakeTimers();
    const r = new MemoryRedisClient('p:');
    expect(await r.set('a', 'x', 'EX', 10, 'NX')).toBe('OK');
    expect(await r.set('a', 'y', 'EX', 10, 'NX')).toBeNull();
    expect(await r.get('a')).toBe('x');
    expect(await r.ttl('a')).toBe(10);
    await r.set('b', '1', 'PX', 500);
    vi.advanceTimersByTime(600);
    expect(await r.get('b')).toBeNull();
    expect(await r.ttl('b')).toBe(-2);
    expect(await r.del('a', 'missing')).toBe(1);
    expect(await r.ping()).toBe('PONG');
  });

  it('MULTI incr + expire NX keeps the first TTL (incrWithTtl)', async () => {
    vi.useFakeTimers();
    const r = new MemoryRedisClient();
    const first = await r.multi().incr('c').expire('c', 60, 'NX').exec();
    expect(first[0]).toEqual([null, 1]);
    vi.advanceTimersByTime(30_000);
    await r.multi().incr('c').expire('c', 60, 'NX').exec();
    expect(await r.get('c')).toBe('2');
    expect(await r.ttl('c')).toBe(30); // NX did not extend it
    vi.advanceTimersByTime(31_000);
    expect(await r.get('c')).toBeNull();
  });

  it('SCAN returns prefixed keys matching the glob, like ioredis with keyPrefix', async () => {
    const r = new MemoryRedisClient('rshub:');
    await r.set('catalog:1', 'a');
    await r.set('catalog:2', 'b');
    await r.set('home', 'c');
    const [cursor, keys] = await r.scan('0', 'MATCH', 'rshub:catalog:*', 'COUNT', 200);
    expect(cursor).toBe('0');
    expect(keys.sort()).toEqual(['rshub:catalog:1', 'rshub:catalog:2']);
  });

  it('sets: SADD/SREM report changes', async () => {
    const r = new MemoryRedisClient();
    expect(await r.sadd('s', 'u1')).toBe(1);
    expect(await r.sadd('s', 'u1')).toBe(0);
    expect(await r.srem('s', 'u1')).toBe(1);
  });

  it('EVAL: compare-and-delete lock release only deletes the holder’s lock', async () => {
    const r = new MemoryRedisClient();
    await r.set('lock', 'token-a', 'PX', 1000, 'NX');
    expect(await r.eval(COMPARE_AND_DELETE, 1, 'lock', 'token-b')).toBe(0);
    expect(await r.eval(COMPARE_AND_DELETE, 1, 'lock', 'token-a')).toBe(1);
    expect(await r.get('lock')).toBeNull();
  });

  it('EVAL: rate-limit window counts hits and blocks over the limit', async () => {
    const script = 'local blockDuration = tonumber(ARGV[3])'; // marker of the throttler script
    const r = new MemoryRedisClient();
    for (let i = 1; i <= 2; i++) {
      const [hits, , blocked] = (await r.eval(script, 2, 'h', 'b', '60000', '2', '60000')) as number[];
      expect([hits, blocked]).toEqual([i, 0]);
    }
    const [hits, , blocked, blockMs] = (await r.eval(script, 2, 'h', 'b', '60000', '2', '60000')) as number[];
    expect(hits).toBe(3);
    expect(blocked).toBe(1);
    expect(blockMs).toBe(60000);
    await expect(r.eval('return 1', 0)).rejects.toThrow('unsupported EVAL');
  });
});
