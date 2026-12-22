# The "next" version

New features go on the `next` branch. A push to it deploys to https://mv-next.inite.tech, which has its own API
(https://mv-next-api.inite.tech) and its own database. The live site (`main`, https://mv.inite.tech) is not touched.

- `.github/workflows/deploy-next.yml` lints, tests and builds on GitHub, then puts the files on the VM in the container
  `lms-next-web`. If the new version is not healthy, the previous one is put back.
- `npm run build:next` is the production build with `src/environments/environment.next.ts`. Keep that file the same as
  `environment.ts` apart from the API address.
- The security policy in `nginx-security-headers.conf` names the live API; the workflow swaps in the next one, and stops
  if the live address is anywhere in the build.
- Vercel does not build `next` (`vercel.json`, `git.deploymentEnabled`).
- A feature that needs both repos: push the backend first.
- To release: merge `next` into `main`.

The database, backups, settings and what is switched off there (email, push) are described in the backend repo,
`docs/next-environment.md`.
