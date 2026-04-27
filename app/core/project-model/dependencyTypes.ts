export type DependencyStatus = 'ok' | 'missing' | 'invalid' | 'warning';

export interface DependencyCheckResult {
  id: string;
  name: string;
  status: DependencyStatus;
  version?: string;
  path?: string;
  message: string;
  fixHint?: string;
}
