# JEE Arena private Worker test

This branch builds only the separate jee-arena-neon-test Worker. Do not merge its test authentication into the ChatGPT Sites deployment. The Worker rejects requests without matching credentials, strips incoming Sites identity headers and uses a separate test identity for each login. All accounts here are temporary testers. Use only synthetic data. Uploaded images live in the isolated Neon branch alongside ownership metadata.

## Runtime

Set DATABASE_URL to the Neon test branch URL and ARENA_TEST_USERS to a JSON object mapping lower-case usernames to independent random passwords of at least 24 characters. Set both as encrypted Worker runtime secrets. Keep them out of Git and the browser bundle. The Worker will deny access until configured.

## Verification

With Node 24 and the disposable test branch selected, set DATABASE_URL and set ARENA_TEST_HOST independently to its expected endpoint hostname. The integration suite creates a unique paper and room and cleans up only its own test records.

```sh
npm ci
npm test
node scripts/neon-route-test.mjs
npm run build
node scripts/worker-local-test.mjs
npx wrangler deploy --dry-run --config dist/server/wrangler.json
```

For browser checks set BROWSER_CHECK=1 and install Python Playwright with Chromium. Optionally specify CHROMIUM_PATH. Local Worker tests use Miniflare with outbound HTTPS forwarded through Node to the Neon SQL endpoint. The route test substitutes the platform identity and environment only. Neither test targets the live app.

## Student portal

Build the separate public Worker with `ARENA_PORTAL=student npm run build`. Check the generated name is jee-arena-students and ARENA_PORTAL is student. Set only the same isolated Neon DATABASE_URL runtime secret there. Never put ARENA_TEST_USERS on the public Worker. Build the teacher Worker without the environment override and keep its account-only Access policy enabled for all traffic.

Student links create a random browser credential in an HTTP-only, secure, first-party cookie. Neon uses the digest as a pseudonymous ID. A shared browser profile shares progress. Clearing site data or changing browser profiles starts a new identity. This supports informal practice, not proctored exams or verified attendance. The cookie expires after 180 days. Use the public host for student test and PYQ invite links.

For browser tests run the Worker check after each build. Student tests use two fresh browser contexts and reload each page. Teacher tests use ephemeral credentials. Both require the isolated test database.

## Combined entry

The public Worker built with ARENA_PORTAL=student now serves both entry cards. Its root accepts a published test code. Paper links continue to use the full paper ID. The Cloudflare account-only Worker remains separate.

Apply db/classroom.sql followed by db/teacher-accounts.sql before deploying. Teachers choose a unique case-insensitive username and private password. Passwords are stored as salted bcrypt hashes. Sessions expire after eight hours. Teachers can convert a previous workspace once using an active session or the original key. This preserves ownership and retires the key. There is no password reset flow. Students use a separate classroom password.

Run COMBINED_CHECK=1 node scripts/worker-local-test.mjs with the isolated test database to exercise two teachers, a student, publication, code lookup, grading, sign-out and reopening a workspace. The test cleans up its own temporary records.

## Password-protected classes

Apply db/classroom.sql to the same Neon branch before deploying either portal. It enables pgcrypto and adds the classroom and student-access tables. Use the same build revision for both portals.

Teachers choose a student password from Overview. A 10-character classroom code and link are generated on first setup. A 12-character test code and direct link still identify an individual paper. Send the password separately. It is stored as a salted bcrypt hash and cannot be viewed later. Changing the password keeps the classroom code and invalidates existing student grants immediately. Avoid changing it while a test is running. Student access expires after eight hours or on leaving the classroom.

Teachers can prepare drafts without a student password. Existing papers stay locked until their teacher sets one. New papers default to classroom visibility. Link-only papers and assigned batches still require the appropriate invitation or batch membership. General PYQ practice remains independent of classrooms.
