// work_space access for the api (contracts/01-template.md). Everything template-related that
// public/admin/internal routes need lives behind this barrel so routes never touch fs directly.
export { safePath, resolveSafePath } from './paths.js';
export {
  createWorkspace,
  workspacePaths,
  type TemplateEntry,
  type Workspace,
  type WorkspaceFileInfo,
} from './workspace.js';
