import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blankGame, type Game } from '../src/types/index.ts'
import { grouped, ordered, score, windowed, duplicates, wire } from '../src/utils/library.ts'
const game = (id: number): Game => ({
  ...blankGame,
  id: String(id),
  info: { ...blankGame.info, title: 'Game ' + id },
  played: id * 100,
  added: id,
  last: id,
})
test('accent-insensitive fuzzy matching ranks continuous names first', () => {
  assert.ok(score('Pokémon', 'pokemon') > score('Pocket monsters', 'pmon'))
  assert.equal(score('Racer', 'abc'), 0)
  assert.ok(score('Star Wanderer', 'stwr') > 0)
})
test('natural sorting, smart lists, duplicates and wire values', () => {
  const data = [game(10), game(2), game(0)]
  assert.deepEqual(
    ordered(data, 'Alphabetical').map((g) => g.id),
    ['0', '2', '10'],
  )
  assert.equal(grouped(data, 'Recently played').length, 2)
  assert.equal(grouped(data, 'Never played')[0].id, '0')
  assert.equal(grouped(data, 'Most played')[0].id, '10')
  assert.equal(duplicates([...data, game(2)]).length, 2)
  assert.ok(!('last' in wire(game(1))))
  assert.ok(!('favorite' in wire(game(1))))
})
test('10,000 titles only mount visible rows and bounded overscan', () => {
  const data = Array.from({ length: 10000 }, (_, i) => game(i))
  assert.equal(ordered(data, 'Most played')[0].id, '9999')
  for (const cols of [1, 4, 7, 10])
    for (const row of [56, 86, 314]) {
      const full = Math.ceil(data.length / cols) * row
      for (let scroll = 0; scroll <= full - 800; scroll += 1541) {
        const r = windowed(data.length, cols, row, scroll, 800)
        assert.equal(r.full, full)
        assert.ok(r.from <= Math.floor(scroll / row) * cols)
        assert.ok(r.to >= Math.ceil((scroll + 800) / row) * cols)
        assert.ok(r.to - r.from <= (Math.ceil(800 / row) + 5) * cols)
      }
    }
})
test('all eight locale files contain the same translated key set', () => {
  const read = (k: string) =>
    JSON.parse(
      readFileSync(new URL('../src/locales/' + k + '.json', import.meta.url), 'utf8'),
    ) as Record<string, string>
  const en = read('en')
  for (const lang of ['es', 'fr', 'pt', 'de', 'ja', 'ko', 'zh-CN']) {
    const other = read(lang)
    assert.deepEqual(Object.keys(other).sort(), Object.keys(en).sort())
    assert.ok(Object.values(other).every((v) => v.trim().length > 0))
    assert.notEqual(other.Home, 'Home')
  }
})
