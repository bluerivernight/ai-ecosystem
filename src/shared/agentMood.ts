import type { AgentProfile, TaskRecord } from './types.ts';

export interface AgentMoodStatus {
  emoji: string;
  label: string;
  accentColor: string;
  successRate: number; // 0..100
  totalAttempts: number;
  failedCount: number;
}

/**
 * Computes a live emoji mood badge & task success rate for each OblivionOS agent
 * based on active task progress, recent failure/completion outcomes, and Gate status.
 */
export function computeAgentMood(
  agent: AgentProfile,
  tasks: TaskRecord[],
  pendingGateCount = 0
): AgentMoodStatus {
  const agentTasks = tasks.filter((t) => t.assignedAgentId === agent.id);
  const completedCount = agentTasks.filter((t) => t.status === 'completed').length;
  const failedCount = agentTasks.filter((t) => t.status === 'failed').length;
  const finishedCount = completedCount + failedCount;
  const effectiveCompleted = Math.max(completedCount, agent.completedTasks || 0);
  const totalAttempts = effectiveCompleted + failedCount;
  const successRate =
    totalAttempts > 0 ? Math.round((effectiveCompleted / totalAttempts) * 100) : 100;

  const latestTask = agentTasks[agentTasks.length - 1];

  // 1. Boss holding proposals at The Gate
  if (agent.isBoss && pendingGateCount > 0 && agent.state === 'idle') {
    return {
      emoji: '🛡️',
      label: 'Holding The Gate',
      accentColor: '#FF9838',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  // 2. Active task in progress / working
  if (agent.state === 'working' || latestTask?.status === 'in_progress') {
    if (effectiveCompleted >= 2 && successRate >= 90) {
      return {
        emoji: '🔥',
        label: 'In the Zone',
        accentColor: '#FF9838',
        successRate,
        totalAttempts,
        failedCount
      };
    }
    return {
      emoji: '⚡',
      label: 'Executing Task',
      accentColor: '#5BE05E',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  // 3. Reporting / just wrapped a task
  if (agent.state === 'reporting') {
    return {
      emoji: '🎉',
      label: 'Delivering Result',
      accentColor: '#4AD8FF',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  // 4. Walking to mission vs ambient patrol
  if (agent.state === 'walking' || latestTask?.status === 'walking') {
    if (agent.currentTaskId) {
      return {
        emoji: '🚀',
        label: 'En Route',
        accentColor: '#FFB020',
        successRate,
        totalAttempts,
        failedCount
      };
    }
    return {
      emoji: '🧭',
      label: 'Patrolling Map',
      accentColor: '#4AD8FF',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  // 5. Recent failure or degraded success rate
  if (latestTask?.status === 'failed' || (finishedCount > 0 && successRate < 65)) {
    return {
      emoji: '😣',
      label: 'Needs Review',
      accentColor: '#FF5C6C',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  // 6. Idle mastery / high-streak states
  if (effectiveCompleted >= 3 && successRate >= 95) {
    return {
      emoji: '✨',
      label: 'Peak Performance',
      accentColor: '#CE4BFF',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  if (effectiveCompleted >= 1 && successRate >= 80) {
    return {
      emoji: '😄',
      label: 'Mission Complete',
      accentColor: '#5BE05E',
      successRate,
      totalAttempts,
      failedCount
    };
  }

  return {
    emoji: '😌',
    label: 'Ready on Station',
    accentColor: agent.accentColor || '#4AD8FF',
    successRate,
    totalAttempts,
    failedCount
  };
}
