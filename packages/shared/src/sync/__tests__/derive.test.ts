import { describe, expect, it } from 'vitest';
import { defaultAnswerRows } from '../answer-rows.js';
import { AMSTAR2_DATA_KEYS } from '../../checklists/amstar2/index.js';
import { amstar2ProgressFromRows, deriveFinalized, scoreChecklistRows } from '../derive.js';

describe('ROBINS-I Section B early stop', () => {
  it.each([
    ['sectionB.b2', 'Y'],
    ['sectionB.b2', 'PY'],
    ['sectionB.b3', 'Y'],
    ['sectionB.b3', 'PY'],
  ])('scores Critical when %s is %s, with the domains left unanswered', (key, answer) => {
    const flat = { ...defaultAnswerRows('ROBINS_I'), [key]: answer };

    expect(scoreChecklistRows('ROBINS_I', flat)).toBe('Critical');
    expect(deriveFinalized('ROBINS_I', flat).consolidatedAnswers?.overall).toBe('Critical');
  });

  it('stays Incomplete when Section B does not stop the assessment', () => {
    const flat = { ...defaultAnswerRows('ROBINS_I'), 'sectionB.b2': 'N', 'sectionB.b3': 'PN' };

    expect(scoreChecklistRows('ROBINS_I', flat)).toBe('Incomplete');
  });
});

describe('AMSTAR 2 progress', () => {
  const answered = (keys: readonly string[]) =>
    Object.fromEntries(keys.map(key => [`${key}.answers`, [[false], [true, false]]]));

  it('starts at zero, pointing at the first question', () => {
    const progress = { answered: 0, total: 18, firstUnanswered: 'q1' };
    expect(amstar2ProgressFromRows({})).toEqual(progress);
    expect(amstar2ProgressFromRows(defaultAnswerRows('AMSTAR2'))).toEqual(progress);
  });

  it('counts the two parts of a split question separately', () => {
    const flat = answered(AMSTAR2_DATA_KEYS.filter(key => key !== 'q9b'));
    expect(amstar2ProgressFromRows(flat)).toEqual({
      answered: 17,
      total: 18,
      firstUnanswered: 'q9b',
    });
    expect(scoreChecklistRows('AMSTAR2', flat)).toBe('Incomplete');
  });

  it('ignores supporting checkboxes without a final answer', () => {
    const flat = { ...answered(AMSTAR2_DATA_KEYS), 'q4.answers': [[true], [false, false]] };
    expect(amstar2ProgressFromRows(flat).firstUnanswered).toBe('q4');
  });

  it('is complete exactly when a score is available', () => {
    const flat = answered(AMSTAR2_DATA_KEYS);
    expect(amstar2ProgressFromRows(flat).firstUnanswered).toBeNull();
    expect(scoreChecklistRows('AMSTAR2', flat)).not.toBe('Incomplete');
  });
});
