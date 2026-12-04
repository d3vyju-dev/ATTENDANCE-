# Attendance Tracker (Cloudflare Workers + D1)

## Setup (needs Node.js and a Cloudflare account)

    npx wrangler login
    npx wrangler d1 create attendance-db      # copy the database_id into wrangler.toml
    npx wrangler d1 execute attendance-db --remote --file=schema.sql
    npx wrangler deploy
    npx wrangler secret put ADMIN_PASSWORD    # choose a strong password

Student and admin login: `/`  Admin username: `admin`

## Local testing

    echo 'ADMIN_PASSWORD="local-test-password"' > .dev.vars
    npx wrangler d1 execute attendance-db --local --file=schema.sql
    npx wrangler dev

## Notes

GitHub stores the code, but GitHub Pages cannot run this backend. Deploy with Wrangler.
There is no login rate limiting; add a Cloudflare rate limiting rule before real use.
