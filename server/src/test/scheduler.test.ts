import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCronExpression,
  buildDiscoveryCronExpression,
  computeNextRunIso,
  isValidCronExpression,
  isValidTimezone,
} from '../services/scheduler.js';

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

test('buildDiscoveryCronExpression handles 1440-minute interval cleanly instead of */23', () => {
  assert.equal(buildDiscoveryCronExpression(30), '*/30 * * * *');
  assert.equal(buildDiscoveryCronExpression(60), '0 */1 * * *');
  assert.equal(buildDiscoveryCronExpression(360), '0 */6 * * *');
  assert.equal(buildDiscoveryCronExpression(1440), '0 0 * * *');
});

test('isValidTimezone and isValidCronExpression reject invalid inputs safely', () => {
  assert.equal(isValidTimezone('Europe/Dublin'), true);
  assert.equal(isValidTimezone('Mars/Olympus_Mons'), false);
  assert.equal(isValidCronExpression('0 9 * * *', 'UTC'), true);
  assert.equal(isValidCronExpression('not a cron', 'UTC'), false);
});
