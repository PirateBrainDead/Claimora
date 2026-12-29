import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCronExpression, computeNextRunIso } from '../services/scheduler.js';

test('buildCronExpression converts daily time cleanly and respects disabled mode', () => {
  assert.equal(buildCronExpression({ mode: 'daily', dailyTime: '09:30', cronExpression: '' }), '30 9 * * *');
  assert.equal(buildCronExpression({ mode: 'cron', dailyTime: '09:00', cronExpression: '0 */6 * * *' }), '0 */6 * * *');
  assert.equal(buildCronExpression({ mode: 'disabled', dailyTime: '09:00', cronExpression: '' }), null);
});

test('computeNextRunIso returns a valid future ISO timestamp for timezone-aware daily schedule', () => {
  const next = computeNextRunIso({
    runOnStart: true,
    startDelaySeconds: 20,
    mode: 'daily',
    dailyTime: '09:00',
    cronExpression: '0 9 * * *',
    timezone: 'America/New_York',
  });
  assert.ok(next !== null);
  assert.ok(Date.parse(next) > Date.now());
});
