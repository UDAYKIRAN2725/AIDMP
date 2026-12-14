import type { GitOverview, GitRepositoryInfo } from '@aidmp/shared';

/**
 * Port for source-control data. The current implementation (DbGitProvider) serves seeded/mock data
 * from the database. To integrate GitHub or GitLab, implement this interface with an API client
 * (Octokit, @gitbeaker/rest, ...) and select it in `getGitProvider()`.
 */
export interface GitProviderClient {
  readonly name: string;
  getOverview(repositories: GitRepositoryInfo[]): Promise<Omit<GitOverview, 'repositories'>>;
}
