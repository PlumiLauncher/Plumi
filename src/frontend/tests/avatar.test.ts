import test from 'node:test'
import assert from 'node:assert/strict'
import { frame, moveCrop, centered, initial } from '../src/utils/avatar.ts'

test('avatar initials keep one user-perceived character', () => {
  assert.equal(initial('  kyros', 'en'), 'K')
  assert.equal(initial('🍉fruit', 'en'), '🍉')
  assert.equal(initial('👩🏽‍💻dev', 'en'), '👩🏽‍💻')
  assert.equal(initial('櫻花', 'ja'), '櫻')
  assert.equal(initial('ßeta', 'de'), 'S')
})
test('the visible square stays inside portrait and landscape photos', () => {
  for (const [w, h] of [
    [800, 100],
    [100, 804],
    [1600, 1600],
    [1, 756],
  ]) {
    for (const zoom of [1, 1.1, 3, 4]) {
      for (const [dx, dy] of [
        [1000, -700],
        [-400, 600],
        [0.1, -0.5],
      ]) {
        const { x, y, size } = frame(w, h, moveCrop(w, h, { ...centered, zoom }, dx, dy))
        assert.ok(x >= 0 && y >= 0 && x + size <= w + 0.0001 && y + size <= h + 0.0001)
        assert.equal(size, Math.min(w, h) / zoom)
      }
    }
  }
})
