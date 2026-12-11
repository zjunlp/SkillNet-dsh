import { join } from 'node:path';
import { createAnalysisConversation } from './analysis-conversation.js';
import { readFeatures } from './features.js';
import { createTaskStore } from './task-store.js';
import { createUsageStore } from './usage-store.js';
import { createLibraryConnections } from './workspace/connections.js';
import { createWorkspaceJobs } from './workspace/jobs.js';
import { createWorkspaceRouting } from './workspace/routing.js';
import { createWorkspaceSettings } from './workspace/settings.js';
import { createWorkspaceState } from './workspace/state.js';

export { reviewSampleFile } from './workspace/jobs.js';

export function createWorkspace(ctx, run, library, hostModel, options = {}) {
  const root = join(library.home, 'skillnet');
  const state = createWorkspaceState(root);
  const taskStore = createTaskStore(root);
  const usageStore = createUsageStore(root);
  const locks = new Set();
  const evaluationBatches = new Set();
  let preparing = 0;
  const trackPreparation = action => async (...args) => {
    options.assertAvailable?.();
    preparing++;
    try { return await action(...args); }
    finally { preparing--; }
  };
  async function recordUsage(event, picks) {
    try {
      if ((await readFeatures(library.home)).libraryUsageSummary) await usageStore.record(event, picks);
    } catch { /* An unavailable usage log cannot affect a workbench operation. */ }
  }

  const configuration = createWorkspaceSettings(ctx, run, library.home, state, options);
  const connections = createLibraryConnections(library, configuration.configured, state, { locks, evaluationBatches });
  const analysisConversation = createAnalysisConversation(ctx, {
    root, selected: connections.selected, configured: configuration.configured, hostModel, locks,
  });
  const jobs = createWorkspaceJobs(ctx, {
    root, run, library, hostModel, connections, configuration, taskStore,
    locks, evaluationBatches, analysisConversation, recordUsage,
  });
  const routing = createWorkspaceRouting(ctx, {
    library, hostModel, connections, configuration, jobs, usageStore, taskStore, recordUsage,
  });
  const { listLibraries, connect, reconnect, forget, createDefault, createNamed, installTargets, install, config } = connections;
  const { start, cancel, tasks, getTask, latestEvaluation, publish, editDraft, reviewSample } = jobs;
  return {
    ...configuration, ...routing,
    analysisConversation: { ...analysisConversation, draft: trackPreparation(analysisConversation.draft),
      confirm: trackPreparation(analysisConversation.confirm), step: trackPreparation(analysisConversation.step) },
    listLibraries, connect, reconnect, forget, createDefault, createNamed, installTargets, install, config,
    start: trackPreparation(start), cancel, tasks, getTask, latestEvaluation, publish, editDraft,
    reviewSample: trackPreparation(reviewSample),
    busy: () => Boolean(preparing || jobs.busy() || analysisConversation.busy()),
  };
}
