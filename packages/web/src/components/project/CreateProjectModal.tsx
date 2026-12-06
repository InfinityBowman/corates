/**
 * CreateProjectModal - Composer-style dialog for creating a new project.
 *
 * Collects a project name, then lands the owner on the Overview tab where
 * first-run setup lives. The project always goes in the workspace the user
 * owns, since only workspace owners create projects.
 */

import { useState, useEffect } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CommandIcon, CornerDownLeftIcon } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useOwnedWorkspace } from '@/hooks/useWorkspaces';
import { queryKeys } from '@/lib/queryKeys';
import { handleError, isErrorCode, getDomainError } from '@/lib/error-utils';
import { AUTH_ERRORS } from '@corates/shared';
import type { ChecklistType } from '@corates/shared/sync';
import { createProject } from '@/server/functions/org-projects.functions';
import { clientLogger } from '@/lib/clientLogger';
import { cn } from '@/lib/utils';
import { useProjectCreateRestriction } from '@/components/dashboard/NewProjectButton';
import { getRestrictionCopy } from '@/components/dashboard/ContactPrompt';

interface CreateProjectModalProps {
  open: boolean;
  onOpenChange: (_open: boolean) => void;
}

interface LimitCopy {
  title: string;
  message: string;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// The server's answer when it refuses a new project, as copy the person can act on
function limitCopyFromError(details: Record<string, unknown> | undefined): LimitCopy | null {
  const used = Number(details?.used);
  const limit = Number(details?.limit);
  switch (details?.reason) {
    case 'free_project_cap':
      return {
        title: 'Free plan limit reached',
        message: `Free includes ${plural(limit, 'project')} across all the workspaces you own, and you have used it. Upgrade your workspace to create more.`,
      };
    case 'quota_exceeded':
      return {
        title: 'Project limit reached',
        message: `Your plan includes ${plural(limit, 'project')} in this workspace, and it already has ${used}. Upgrade your plan to create more.`,
      };
    case 'missing_entitlement':
      return getRestrictionCopy({ restrictionType: 'entitlement', projectCount: 0 });
    default:
      return null;
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

const TOOLS: {
  type: ChecklistType;
  name: string;
  description: string;
  dotClass: string;
}[] = [
  {
    type: 'AMSTAR2',
    name: 'AMSTAR 2',
    description: 'Quality of systematic reviews',
    dotClass: 'bg-blue-500',
  },
  {
    type: 'ROB2',
    name: 'RoB 2',
    description: 'Risk of bias in randomized trials',
    dotClass: 'bg-violet-500',
  },
  {
    type: 'ROBINS_I',
    name: 'ROBINS-I',
    description: 'Risk of bias in non-randomized studies',
    dotClass: 'bg-emerald-500',
  },
];

export function CreateProjectModal({ open, onOpenChange }: CreateProjectModalProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [projectName, setProjectName] = useState('');
  const [selectedTools, setSelectedTools] = useState<Set<ChecklistType>>(() => new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Always the user's own workspace, wherever they open this from.
  const { workspace: resolvedOrg } = useOwnedWorkspace();

  // Every entry point (dashboard, sidebar) lands here, so the limit is checked here
  // rather than trusting each caller to gate its button.
  const { restrictionType, projectCount, quotaLimit } = useProjectCreateRestriction();
  const [serverLimit, setServerLimit] = useState<LimitCopy | null>(null);
  // A successful create refetches the count; don't flash the limit while closing.
  const [created, setCreated] = useState(false);
  // Reset during render, not in an effect, so a reopen shows the limit on its first paint.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setCreated(false);
  }

  useEffect(() => {
    if (!open) {
      setProjectName('');
      setSelectedTools(new Set());
      setServerLimit(null);
    }
  }, [open]);

  const limitCopy =
    serverLimit ??
    (restrictionType && !created ?
      getRestrictionCopy({ restrictionType, projectCount, quotaLimit })
    : null);

  const canSubmit = projectName.trim().length > 0 && !isSubmitting && !!resolvedOrg;

  const toggleTool = (type: ChecklistType) => {
    setSelectedTools(prev => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();

    if (!projectName.trim() || !resolvedOrg) return;

    const orgId = resolvedOrg.id;

    setIsSubmitting(true);
    try {
      const newProject = (await createProject({
        data: {
          orgId,
          name: projectName.trim(),
        },
      })) as { id: string };

      setCreated(true);
      clientLogger.info('client.project.created');
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      // The Free cap counts server-side now, so the count has to refetch or the
      // button stays enabled until the subscription query goes stale.
      queryClient.invalidateQueries({ queryKey: queryKeys.subscription.all });
      onOpenChange(false);

      navigate({ to: '/projects/$projectId', params: { projectId: newProject.id } });
    } catch (error: unknown) {
      const domainError = getDomainError(error);
      const copy =
        domainError && isErrorCode(domainError, AUTH_ERRORS.FORBIDDEN.code) ?
          limitCopyFromError(domainError.details as Record<string, unknown> | undefined)
        : null;
      if (copy) {
        setServerLimit(copy);
      } else {
        await handleError(error, { toastTitle: 'Could not create the project' });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canSubmit) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='gap-0 overflow-hidden p-0 sm:max-w-155'
        showCloseButton={false}
        data-testid='create-project-dialog'
      >
        <div className='border-b px-4 py-3.5'>
          <DialogTitle className='text-[15px] font-semibold'>New project</DialogTitle>
        </div>

        {limitCopy && (
          <div data-testid='create-project-limit'>
            <div className='flex flex-col gap-1 px-4 pt-4 pb-5'>
              <p className='text-sm font-medium'>{limitCopy.title}</p>
              <p className='text-muted-foreground text-sm'>{limitCopy.message}</p>
            </div>
            <div className='bg-muted/50 flex items-center justify-end gap-1.5 border-t px-4 py-2.5'>
              <Button type='button' variant='outline' size='sm' onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button size='sm' asChild>
                <a href='/pricing'>View plans</a>
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} hidden={!!limitCopy}>
          <div className='flex flex-col gap-1.5 px-4 pt-4 pb-5'>
            <label htmlFor='project-name' className='text-sm font-medium'>
              Project name
            </label>
            <Input
              id='project-name'
              type='text'
              placeholder='Exercise therapy for chronic low back pain'
              required
              value={projectName}
              onChange={e => setProjectName(e.target.value)}
              autoFocus
            />
          </div>

          <div className='px-4 pb-4'>
            <div className='mb-2 flex items-baseline gap-1.5 text-xs'>
              <span className='text-muted-foreground font-medium'>
                Appraisal tools you expect to use
              </span>
              <span className='text-muted-foreground/70'>optional, pick any</span>
            </div>
            <div className='grid grid-cols-1 gap-2 sm:grid-cols-3'>
              {TOOLS.map(tool => {
                const selected = selectedTools.has(tool.type);
                return (
                  <button
                    key={tool.type}
                    type='button'
                    aria-pressed={selected}
                    onClick={() => toggleTool(tool.type)}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-lg border px-3 py-3 text-left transition-colors',
                      selected ?
                        'border-primary bg-primary/5 ring-primary ring-1 ring-inset'
                      : 'border-border bg-card hover:border-muted-foreground/40',
                    )}
                  >
                    <span className='flex w-full items-center gap-2 text-sm font-medium'>
                      <span className={cn('size-2 shrink-0 rounded-full', tool.dotClass)} />
                      {tool.name}
                      <span
                        className={cn(
                          'ml-auto flex size-3.5 items-center justify-center rounded-[3px] border',
                          selected ?
                            'border-primary bg-primary text-primary-foreground'
                          : 'border-input',
                        )}
                      >
                        {selected && <CheckIcon className='size-2.5' strokeWidth={3} />}
                      </span>
                    </span>
                    <span className='text-muted-foreground text-xs leading-snug'>
                      {tool.description}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className='text-muted-foreground mt-3 text-xs'>
              Nothing is locked in. Any tool can be used on any study later.
            </p>
          </div>

          <div className='bg-muted/50 flex items-center justify-end gap-1.5 border-t px-4 py-2.5'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type='submit'
              size='sm'
              disabled={!canSubmit}
              data-testid='create-project-submit'
            >
              {isSubmitting ? 'Creating...' : 'Create project'}
              {!isSubmitting && (
                <span className='ml-0.5 inline-flex items-center gap-0.5 opacity-70' aria-hidden>
                  {isMac ?
                    <CommandIcon className='size-2.5' />
                  : <span className='text-2xs'>Ctrl</span>}
                  <CornerDownLeftIcon className='size-2.5' />
                </span>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
