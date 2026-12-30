# generated-beach
A website displaying a generated beach that will never be the same

## Deploying to Cloudflare

This project uses Cloudflare Workers Static Assets. Vite builds the site into `dist/`, and [`wrangler.jsonc`](./wrangler.jsonc) configures the `beach.jasonsuttles.dev` custom domain.

Before the first deploy, make sure `jasonsuttles.dev` is an active DNS zone in the Cloudflare account you will use, and authenticate Wrangler:

```sh
npx wrangler login
```

Validate the build and deployment configuration without publishing:

```sh
npm ci
npm test
npm run build
npx wrangler deploy --dry-run
```

Deploy the site:

```sh
npm run deploy
```

To create or update a branch Preview, run this from the branch you want to review:

```sh
npx wrangler preview
```

Wrangler uses the current Git branch as the Preview name. This repository does not yet configure automatic PR builds or comments; enable Preview Builds in Cloudflare Workers Builds (or add a GitHub Actions workflow) for that.
