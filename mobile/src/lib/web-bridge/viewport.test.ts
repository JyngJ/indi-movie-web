/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

import { KEEP_ZOOM_LOCKED_JS, LOCK_ZOOM_JS } from './viewport.ts';

// 운영 사이트의 값 (루트 src/app/layout.tsx의 viewport)
const ORIGINAL = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';
const LOCKED = `${ORIGINAL}, maximum-scale=1, user-scalable=no`;

const lockZoom = vm.runInNewContext(`(${LOCK_ZOOM_JS})`) as (content: string) => string;

test('기존 값은 그대로 두고 확대 막기만 더한다', () => {
  assert.equal(lockZoom(ORIGINAL), LOCKED);
  assert.equal(lockZoom('width=device-width, maximum-scale=5, user-scalable=yes'), 'width=device-width, maximum-scale=1, user-scalable=no');
  assert.equal(lockZoom(''), 'maximum-scale=1, user-scalable=no');
});

test('이미 막힌 값은 바꾸지 않는다 — 바꾸면 감시가 스스로를 끝없이 부른다', () => {
  assert.equal(lockZoom(LOCKED), LOCKED);
});

/** 스크립트가 쓰는 만큼만 흉내 낸 문서. notify()가 MutationObserver 콜백을 대신 부른다 */
function fakePage() {
  const metas: { content: string; writes: number }[] = [];
  const observed: unknown[] = [];
  let notify = () => {};
  const document = {
    head: null as object | null,
    documentElement: {},
    querySelectorAll: () =>
      metas.map((meta) => ({
        getAttribute: () => meta.content,
        setAttribute: (_: string, value: string) => {
          meta.content = value;
          meta.writes += 1;
        },
      })),
  };
  class MutationObserver {
    constructor(callback: () => void) {
      notify = callback;
    }
    observe(target: unknown) {
      observed.push(target);
    }
  }
  return { document, MutationObserver, metas, observed, notify: () => notify() };
}

test('주입할 때 head·meta가 없어도 나중에 생기면 막고, 원래 값으로 돌아가도 다시 막는다', () => {
  const page = fakePage();
  vm.runInNewContext(KEEP_ZOOM_LOCKED_JS, { document: page.document, MutationObserver: page.MutationObserver });
  assert.deepEqual(page.observed, [page.document.documentElement]);

  page.document.head = {};
  page.notify();
  assert.equal(page.observed.at(-1), page.document.head, 'head가 생기면 head를 지켜본다');

  const meta = { content: ORIGINAL, writes: 0 };
  page.metas.push(meta);
  page.notify();
  assert.equal(meta.content, LOCKED);

  page.notify();
  assert.equal(meta.writes, 1, '이미 막힌 값은 다시 쓰지 않는다');

  meta.content = ORIGINAL;
  page.notify();
  assert.equal(meta.content, LOCKED);
});
