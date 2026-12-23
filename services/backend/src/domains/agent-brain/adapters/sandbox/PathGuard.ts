import { pathInside } from '@/shared/fs/workspaceFs';

export class PathGuard {
  constructor(
    private readonly workspaceHostDir: string,
    private readonly artifactsHostDir: string,
  ) {}

  private resolveSafe(root: string, target: string): string {
    return pathInside(root, target.replace(/^~\//, ''));
  }

  workspacePath(relativePath: string): string {
    return this.resolveSafe(this.workspaceHostDir, relativePath);
  }

  artifactPath(name: string): string {
    return this.resolveSafe(this.artifactsHostDir, name);
  }
}

