import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanItem } from '@/types/chat';
import { PlanPanel } from './PlanPanel';

const chat = vi.hoisted(() => ({ plan: [] as unknown[] }));
vi.mock('@modules/chat/model/AIChatContext', () => ({ useAIChat: () => chat }));

const MINUTE = 60_000;
const NOW = new Date('2026-12-22T12:00:00Z').getTime();
const show = (plan: Array<Partial<PlanItem>>, isOver = false) => {
  chat.plan = plan.map((item, index) => ({ id: String(index), title: `Step ${index}`, ...item }));
  return render(<PlanPanel isOver={isOver} />);
};

describe('PlanPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says how far the agent is and how long each step took', () => {
    show([
      { status: 'completed', startedAt: NOW - 30 * MINUTE, completedAt: NOW - 10 * MINUTE },
      { status: 'running', startedAt: NOW - 5 * MINUTE },
      { status: 'pending' },
      { status: 'error' },
    ]);
    expect(screen.getByText('1 of 4 steps done')).toBeInTheDocument();
    const steps = screen.getAllByRole('listitem').map((step) => step.textContent);
    expect(steps).toEqual(['Step 0Done, 20 minutes', 'Step 1In progress, 5 minutes', 'Step 2Not started', 'Step 3Failed']);
  });

  it('keeps the notes of a step behind one click, what blocks it first', () => {
    show([{ status: 'blocked', blockedReason: 'Needs an account', notes: 'Tried the public form.' }]);
    const notes = within(screen.getByRole('listitem')).getByRole('group');
    expect(notes).not.toHaveAttribute('open');
    expect(notes).toHaveTextContent('NotesNeeds an account Tried the public form.');
  });

  it('says so when there are no steps, or never were any', () => {
    const { unmount } = show([]);
    expect(screen.getByText(/There are no steps yet/)).toBeInTheDocument();
    unmount();
    show([], true);
    expect(screen.getByText('This agent set itself no steps.')).toBeInTheDocument();
  });
});
