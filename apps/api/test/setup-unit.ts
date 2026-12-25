// Unit tests: deterministic, offline configuration.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://unit@localhost:5432/unit_test';
process.env.REDIS_URL ??= 'redis://localhost:6379/15';
process.env.DATA_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.APP_SECRET ??= 'unit-test-secret-unit-test-secret-unit-test-secret';
