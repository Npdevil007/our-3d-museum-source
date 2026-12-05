# Our 3D Museum

A free, guest-created 3D museum gift. Add a title, creator and recipient names, a gift note, and up to 15 framed photos or clips. Preview the layout before publishing. Visitors can walk through as Kai or Mira and use their own display name. The marked bench in the right room supports sitting and standing with the on-screen button or **E**.

## Run locally

Use Node.js 22.12+ and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

The gallery demo can run without Supabase. The editor and shared links require the API URL in `.env.local`. Treat the edit link as a password. The API stores a hash of its random token. The link token uses a URL fragment and is sent to Supabase in a request header.

Choose multiple photos and clips together to fill the next open frames. Use **Crop, trim, or replace a frame** for individual adjustments. Uploads are compressed in the browser. Photos can be cropped before conversion to WebP and are resized to at most 2048 px on the long edge. A museum can contain up to five H.264 MP4 clips. Each accepted clip runs up to 15 seconds and is at most 20 MB. Browser compression targets 720p when supported. Already-compliant files can be uploaded directly. MP4 clips are trimmed before upload, and a WebP poster is displayed until a visitor approaches.

## Supabase Free backend

The museum API and cleanup job are set up on Supabase project `ubiedoyqlgstendiuqmi`. Run these setup steps only for a new project.

1. Apply the SQL files in `supabase/migrations` in filename order. They set up the museum tables, private media bucket, service-role-only functions, and upload checks.
2. Deploy `supabase/functions/museum` as the `museum` Edge Function using the project’s Supabase CLI or connector. Preserve its `verify_jwt = false` setting so guests can create drafts. The function checks a secret edit token on every creator write after initial draft creation. Leave the service-role key in the Edge Function environment.
3. Apply `deployment/schedule.sql` after the API is deployed. It schedules daily media cleanup at 02:15 UTC. The API stops serving museums 15 days after creation. Cleanup deletes files before their database records. Check the Cron run history and the Edge Function logs after the first run.

The API defaults to accepting browser requests from `https://sushilnepali.com.np` and `http://localhost:5173`. Set the Edge Function variable `MUSEUM_ORIGINS` to a comma-separated list if the deployment origin changes. The 750 MB shared media cap includes pending reservations. The project remains subject to its Supabase Free storage, database, and egress quotas.

## Deploy from GitHub through Cloudflare

1. Put this source package at the root of your chosen GitHub repository. If replacing the legacy prototype, remove `admin.html`, the old `css/` files, and `js/admin.js` and `js/museum.js` from that copy.
2. In **Cloudflare Workers & Pages**, connect the repository to a Worker using **Workers Builds**. Use repository root, Node.js 22.12 or later, **`npm run build`** as the build command, and **`npx wrangler deploy`** as the deploy command.
3. Set the build variable `VITE_MUSEUM_API_URL` to `https://ubiedoyqlgstendiuqmi.supabase.co/functions/v1/museum` or to the chosen project’s corresponding endpoint.
4. The included Wrangler config targets `https://sushilnepali.com.np/museum/` and matches only the museum routes. Deploy into the Cloudflare account that controls this zone. The existing portfolio root keeps its current routing.
5. After both deployments, create a test draft, add a photo and short clip, verify the preview, and publish. Confirm the view link works in a separate browser and the edit page continues to show the same deadline.

Run `npm run build` for the static bundle and `npx wrangler deploy --dry-run` to verify the Cloudflare Worker and asset configuration locally.
