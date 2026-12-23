This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Local infrastructure

The [isolated deployment walkthrough](docs/infrastructure.md#isolated-deployment-walkthrough) covers Docker, a disposable kind cluster, scaling, pod replacement, Terraform and cleanup. Use Linux or Ubuntu WSL2 with Node 24, npm, Docker, kind, kubectl and Terraform 1.17.x. Live Ollama inference in containers is unverified.

[Polaris CI run #1](https://github.com/LakshP77/LakshP77-Polaris/actions/runs/49184798006) passed installation, automated tests, lint, TypeScript and the production build on Linux at `0267480`.

## Personal development

Use Node 24 and npm in the repository root. Run `npm ci` on first setup or when the lockfile changes, then start the working checkout with:

```sh
npm run dev
```

Open [Polaris Opportunities](http://localhost:3000/opportunities). Always use the same browser profile and the exact origin `http://localhost:3000`. Profiles, postings, drafts and tracking are local to that origin. Other hostnames and ports have separate storage. Nothing is migrated. Stop the development session with Ctrl+C before restarting. If port 3000 is occupied, identify its owner before stopping anything. The command exits instead of switching ports.

Reserve 3050–3059 for automated tests in isolated browser contexts with synthetic data. Run test builds from a separate checkout, for example `npm run build` then `npm start -- --hostname 127.0.0.1 --port 3055` on an unused test port. Docker, kind and Terraform deployments have separate lifecycles and ports. See the infrastructure walkthrough above.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
