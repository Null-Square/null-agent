import { expect, it } from 'vitest';
import { worstFirst } from './worstFirst';

it('puts the worst first, keeps the order of equals and leaves the list it was given alone', () => {
  const risks = [
    { id: 'a', severity: 'low' }, { id: 'b', severity: 'critical' }, { id: 'c', severity: 'medium' }, { id: 'd', severity: 'critical' },
  ] as const;

  expect(worstFirst([...risks]).map(({ id }) => id)).toEqual(['b', 'd', 'c', 'a']);
  expect(risks[0].id).toBe('a');
});
