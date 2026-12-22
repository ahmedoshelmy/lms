/**
 * The "next" version (https://mv-next.inite.tech): a production build that talks
 * to its own API and database. Replaces `environment.ts` in a `next` build, so
 * keep the two the same apart from the address; see docs/next-environment.md.
 */
export const environment = {
  production: true,
  apiUrl: 'https://mv-next-api.inite.tech/api',
  allowApiUrlOverride: false,
  errorReportUrl: 'https://mv-next-api.inite.tech/api/client-errors' as string | null,
  features: {},
};
