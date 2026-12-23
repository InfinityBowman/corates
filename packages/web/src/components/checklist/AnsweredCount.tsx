/**
 * AnsweredCount - stands in for the score of an unfinished AMSTAR 2 appraisal.
 * Clicking it jumps to the first part without an answer.
 */

import { useMemo } from 'react';
import { amstar2ProgressFromRows } from '@corates/shared/sync';
import { useChecklistAnswerMap } from '@/project/project-data';

interface AnsweredCountProps {
  projectId: string;
  checklistId: string;
}

function jumpToAnswer(answerKey: string) {
  const target = document.querySelector(`[data-answer-key="${answerKey}"]`);
  target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  target?.querySelector('input')?.focus({ preventScroll: true });
}

export function AnsweredCount({ projectId, checklistId }: AnsweredCountProps) {
  const flat = useChecklistAnswerMap(projectId, checklistId);
  const { answered, total, firstUnanswered } = useMemo(() => amstar2ProgressFromRows(flat), [flat]);

  if (!firstUnanswered) return null;

  return (
    <button
      type='button'
      onClick={() => jumpToAnswer(firstUnanswered)}
      title='Go to the first unanswered part'
      className='bg-secondary text-muted-foreground hover:text-foreground rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums transition-colors'
    >
      {answered}/{total} answered
    </button>
  );
}
