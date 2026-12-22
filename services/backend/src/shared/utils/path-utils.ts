import { pathInside } from '@/shared/fs/workspaceFs';

/** The absolute path of a name in a workspace, or a refusal that names the path. */
export function normalizeAndValidatePath(filePath: string, workspaceDir: string): string {
  if (filePath.includes('\0')) {
    throw new Error('Security: Path contains null bytes. Access denied.');
  }
  try {
    return pathInside(workspaceDir, filePath);
  } catch {
    throw new Error(`Security: Path ${filePath} resolves outside workspace directory. Access denied.`);
  }
}

/**
 * Validate a command to prevent common security issues
 */
export function validateShellCommand(command: string): string | null {
  // Check for null bytes
  if (command.includes('\0')) {
    return 'Security: Command contains null bytes. Execution denied.';
  }
  
  // Newlines are allowed to support multi-line scripts/commands in the sandbox.

  // NOTE (Jan 2026): Removed $(), backtick, and heredoc blocks.
  // Model runs in isolated Docker sandbox - shell scripting is allowed.

  return null; // Command is valid
}
