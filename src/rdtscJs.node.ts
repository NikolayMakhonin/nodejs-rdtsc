import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from './-test/calcMinifiedSize'

describe('rdtscJs', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./rdtscJs.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(628)
  })
})
