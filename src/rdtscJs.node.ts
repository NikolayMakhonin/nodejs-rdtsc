import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'

describe('rdtscJs', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./rdtscJs.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(669)
  })
})
