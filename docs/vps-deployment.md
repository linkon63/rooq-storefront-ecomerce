# Server setup and deployment (VPS)

Rooq on one Ubuntu 24.04 server: Next.js under pm2, nginx in front, database on
Supabase, image copies on the server's disk. For Vercel see
[deployment.md](deployment.md).

```
Browser → nginx (80/443) → Next.js (127.0.0.1:3002) → Supabase Postgres
                                   └→ /var/lib/rooq/media
```

## Before you start

- A VPS with 2 GB RAM or more, near the Supabase database region.
- A domain whose A record (`@` and `www`) points to the server IP.
- The Supabase `DATABASE_URL` and `DIRECT_URL` (see [deployment.md](deployment.md)).
- The code you want to run pushed to the `main` branch.

Replace `<server-ip>` and `<domain>` below.

## 1. Server (once, as root)

```bash
ssh root@<server-ip>
apt update && apt upgrade -y

adduser deploy
usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy   # same SSH key for deploy

ufw allow OpenSSH
ufw allow 80,443/tcp
ufw enable
```

With less than 4 GB RAM, add swap so the build does not run out of memory:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

## 2. Software (once, as deploy)

```bash
ssh deploy@<server-ip>
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs nginx git certbot python3-certbot-nginx
sudo npm i -g pnpm pm2

sudo mkdir -p /var/lib/rooq/media
sudo chown deploy:deploy /var/lib/rooq/media
```

## 3. Code and environment

For a private repository, first run `ssh-keygen -t ed25519`, add
`~/.ssh/id_ed25519.pub` in GitHub → repository → Settings → Deploy keys, and
clone with the SSH URL instead.

```bash
git clone https://github.com/linkon63/rooq-storefront-ecomerce.git rooq
cd rooq
cp .env.example .env
nano .env
chmod 600 .env
```

Set at least (all keys: [environment-variables.md](environment-variables.md)):

| Key | Value |
| --- | --- |
| `DATABASE_URL` | Supabase transaction pooler, port 6543 |
| `DIRECT_URL` | Supabase session pooler, port 5432 |
| `JWT_SECRET` | output of `openssl rand -base64 48` |
| `NEXT_PUBLIC_APP_URL` | `https://<domain>` |
| `NEXT_PUBLIC_SITE_URL` | `https://<domain>` |
| `MEDIA_DIR` | `/var/lib/rooq/media` |

`NEXT_PUBLIC_*` values are fixed at build time: rebuild after changing them.

## 4. Build and start

```bash
pnpm install
pnpm db:migrate:deploy
pnpm build
pm2 start pnpm --name rooq -- start -H 127.0.0.1
pm2 save
pm2 startup        # run the sudo command it prints, so the app starts after a reboot
curl -I http://127.0.0.1:3002
```

On a new, empty database also run `pnpm db:seed` once, with your own
`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`.

## 5. nginx and HTTPS

`sudo nano /etc/nginx/sites-available/rooq`

```nginx
server {
  listen 80;
  server_name <domain> www.<domain>;
  client_max_body_size 6m;   # uploads are up to 5 MB

  location / {
    proxy_pass http://127.0.0.1:3002;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/rooq /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d <domain> -d www.<domain>
```

If Google sign-in is on, add `https://<domain>` to the OAuth client's
authorised JavaScript origins.

## 6. Check

- The home page and `/admin/login` open over HTTPS.
- Upload an image in the admin, open it on the storefront, then
  `ls /var/lib/rooq/media` shows a folder.

## Deploying an update

```bash
cd ~/rooq
git pull
pnpm install
pnpm db:migrate:deploy
pnpm build
pm2 restart rooq
```

The build replaces the running `.next` folder, so the site can show errors for
a few minutes. Deploy at a quiet time.

**Rollback:** `git checkout <previous commit>`, then `pnpm install && pnpm build && pm2 restart rooq`.
Migrations are not undone. Return with `git checkout main`.

## Images

Originals stay in Postgres. With `MEDIA_DIR` set, each image and each resized or
watermarked variant is written to disk on first request and read from there
afterwards. To fetch all originals at once, run `pnpm db:media:download`. The folder needs no backup and can be emptied at any time.

## Troubleshooting

| Problem | Check |
| --- | --- |
| 502 Bad Gateway | `pm2 status`, `pm2 logs rooq` |
| sharp: `Unsupported CPU ... v2 microarchitecture` | set the VPS CPU type to `host` in the provider panel. Until then sharp runs on its slower WebAssembly build (`@img/sharp-wasm32`) |
| Build is `Killed` | not enough memory: add swap (step 1) |
| `P1001` on migrate | `pnpm db:migrate:pg` |
| Upload fails with 413 | `client_max_body_size` in nginx |
| Nothing in the media folder | `MEDIA_DIR` in `.env`, folder owner, then `pm2 restart rooq` |
| Disk filling up | `df -h`, `du -sh /var/lib/rooq/media`, `pm2 flush` |
