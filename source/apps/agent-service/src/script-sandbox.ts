// Per-run sandbox behind the `run_script` / `write_scratch` MCP tools (T-918): one scratch dir +
// one script runner, both dropped when the run ends. No secret ever enters this object.
import path from 'node:path';
import {
  DEFAULT_ERROR_MESSAGES,
  type RunScriptInput,
  type RunScriptOutput,
  type WriteScratchInput,
  type WriteScratchOutput,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import { createScratch, ScratchError, type Scratch } from './scratch.js';
import { createScriptRunner, type ScriptRunnerOptions } from './script-runner.js';

export type ScriptSandboxConfig = {
  /** Interpreter (env AGENT_PYTHON_BIN, default `python3`). */
  pythonBin: string;
  /** Parent of the per-run dirs (env AGENT_SCRATCH_ROOT, default `<tmp>/agent-scratch`). */
  scratchRoot: string;
};

export type ScriptSandbox = {
  readonly scratchDir: string;
  readonly skillsRoot: string;
  runScript(input: RunScriptInput): Promise<RunScriptOutput>;
  writeScratch(input: WriteScratchInput): WriteScratchOutput;
  /** Remove the scratch dir. Idempotent, never throws. */
  dispose(): void;
};

export type CreateScriptSandboxParams = {
  runId: string;
  /** work_space dir; scripts are read from `<workSpaceDir>/.claude/skills`. */
  workSpaceDir: string;
  config: ScriptSandboxConfig;
  logger: Logger;
  /** Test seams (timeouts, limits). */
  runner?: Partial<Pick<ScriptRunnerOptions, 'timeoutMs' | 'outputMaxBytes' | 'maxCalls' | 'memoryLimitBytes' | 'extraEnv'>>;
};

export function skillsRootOf(workSpaceDir: string): string {
  return path.join(workSpaceDir, '.claude', 'skills');
}

export function createScriptSandbox(params: CreateScriptSandboxParams): ScriptSandbox {
  const { logger } = params;
  const skillsRoot = skillsRootOf(params.workSpaceDir);
  const scratch: Scratch = createScratch(params.config.scratchRoot, params.runId);
  const runner = createScriptRunner({
    skillsRoot,
    scratchDir: scratch.dir,
    pythonBin: params.config.pythonBin,
    ...params.runner,
  });

  return {
    scratchDir: scratch.dir,
    skillsRoot,
    async runScript(input) {
      const result = await runner.run(input);
      if ('error' in result) {
        logger.warn({ script: input.script, code: result.error.code, reason: result.error.message }, 'run_script refused or failed');
      } else {
        logger.info(
          { script: input.script, exitCode: result.exitCode, durationMs: result.durationMs, truncated: result.truncated },
          'run_script finished',
        );
      }
      return result;
    },
    writeScratch(input) {
      try {
        const written = scratch.write(input.path, input.content);
        return { ok: true, path: written.path, bytes: written.bytes };
      } catch (err) {
        if (err instanceof ScratchError) {
          logger.warn({ path: input.path, reason: err.message }, 'write_scratch refused');
          return { error: { code: 'INVALID_PARAMS', message: `denied: ${err.message}` } };
        }
        logger.error({ err }, 'write_scratch failed');
        return { error: { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL } };
      }
    },
    dispose() {
      scratch.dispose();
    },
  };
}
