# Free test hosting for LumberCorp

## Best fit: Render Free Web Service

Render is the easiest free host for this exact project because LumberCorp is a normal Node web service (`npm start`, listens on `PORT`, has `/health`).

### Steps

1. Put this project on GitHub:

   ```bash
   cd /home/user/lumbercorp
   git init
   git add .
   git commit -m "Deploy LumberCorp"
   git branch -M main
   git remote add origin https://github.com/YOUR_NAME/lumbercorp.git
   git push -u origin main
   ```

2. Go to Render → New → Web Service.
3. Connect the GitHub repo.
4. Use these settings:

   ```txt
   Name: lumbercorp
   Runtime: Node
   Build command: npm install --omit=dev
   Start command: npm start
   Health check path: /health
   Instance type: Free
   ```

5. Optional remote push:

   ```bash
   npm run push:keys
   ```

   Add these Render environment variables:

   ```txt
   VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...
   VAPID_SUBJECT=mailto:you@example.com
   ```

6. Deploy. Your test URL will look like:

   ```txt
   https://lumbercorp.onrender.com
   ```

### Important free-tier limitations

- Free servers can sleep when idle, causing cold starts.
- The filesystem is ephemeral, so the local `data/push-subscriptions.json` is for testing only.
- User settings/API keys are stored in each browser's local storage or encrypted local vault, so those survive independently of the server.

## Alternative: Koyeb

Use the included `Dockerfile` if you want to try Koyeb or any Docker-friendly free host.

Settings:

```txt
Build: Dockerfile
Port: 3000
Health path: /health
Environment: same VAPID variables if using remote push
```

## Files added for deployment

- `render.yaml` — Render blueprint config.
- `Dockerfile` — generic container deployment.
- `.dockerignore` — cleaner Docker builds.
- `.env.example` — optional push env var template.
