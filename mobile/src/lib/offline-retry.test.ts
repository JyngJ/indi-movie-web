import assert from 'node:assert/strict';
import { test } from 'node:test';

import { registerRetry, retryAll } from './offline-retry.ts';

test('한 번 누르면 실패한 화면을 모두 다시 불러온다', () => {
  const calls: string[] = [];
  const offs = ['map', 'index', 'my'].map((tab) => registerRetry(() => calls.push(tab)));
  retryAll();
  assert.deepEqual(calls, ['map', 'index', 'my']);
  offs.forEach((off) => off());
});

test('안내가 사라진 화면은 다시 불러오지 않는다', () => {
  const calls: string[] = [];
  const offMap = registerRetry(() => calls.push('map'));
  const offFeed = registerRetry(() => calls.push('feed'));
  offMap();
  retryAll();
  assert.deepEqual(calls, ['feed']);
  offFeed();
});

test('다시 불러오자마자 또 실패해 등록돼도 한 번씩만 부른다', () => {
  let calls = 0;
  let off = () => {};
  const retry = () => {
    calls += 1;
    off();
    off = registerRetry(retry);
  };
  off = registerRetry(retry);
  retryAll();
  assert.equal(calls, 1);
  off();
});
