import { describe, expect, it } from 'vitest'
import { groupNoteMarks, noteExcerptAction, snapToLine } from '../src/renderer/src/lib/noteMarks'

describe('snapToLine', () => {
  it('returns null without lines', () => {
    expect(snapToLine([])).toBeNull()
  })

  it('picks the line closest to the middle, breaking ties upward', () => {
    expect(snapToLine([10])).toBe(10)
    expect(snapToLine([10, 38])).toBe(10)
    expect(snapToLine([66, 10, 38])).toBe(38)
  })
})

describe('groupNoteMarks', () => {
  it('shares one balloon between notes on the same line', () => {
    expect(groupNoteMarks([{ id: 2, top: 40 }, { id: 1, top: 10 }, { id: 3, top: 41 }])).toEqual([
      { ids: [1], top: 10 },
      { ids: [2, 3], top: 40 }
    ])
  })
})

describe('noteExcerptAction', () => {
  it('opens the note when it is the only thing on the excerpt', () => {
    expect(noteExcerptAction([], [7])).toBe('note')
  })

  it('asks when there is more than one note or a code too', () => {
    expect(noteExcerptAction([], [7, 8])).toBe('choose')
    expect(noteExcerptAction([3], [7])).toBe('choose')
  })
})
