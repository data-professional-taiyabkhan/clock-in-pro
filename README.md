# Clock-In Pro

A time clock on the phones a team already carries. Staff clock in from inside the workplace's boundary, with a face check or a PIN. Managers get the rota, who's in, who's late, and hours ready for payroll.

Live at [clockinpro.autostrata.ai](https://clockinpro.autostrata.ai).

## How it works

1. A manager signs up and confirms their email with a code. No card: it's free until `CHARGING_FROM` is set (see "Starting to charge").
2. They add a site (postcode, pin and boundary) and their staff. Each person gets a set-up link or QR code.
3. The person opens it on their phone: password, then face or PIN. Nothing to install.
4. From then on: open, tap Clock in, look at the camera. The server decides.

### The face check

The phone only guides ("a bit closer", "turn your head left") and takes two pictures: one straight, one turned to a side the server picks at random. The server (`server/lib/face/`) checks that:

- it's a person and not a photo or a screen,
- the head really turned (a flat picture stays flat),
- nothing covers the face,
- it's the same person who set the account up.

Pictures are measured and dropped, never saved. What's kept is a list of numbers. A PIN is always offered instead, and a workplace can switch the face check off in Settings.

The limits are at the top of `server/lib/face/check.ts`. The models, their licences and what we changed are in `server/face-models/README.md`.

**What it can't promise:** no face check on an ordinary phone camera stops everything. A good video of the right person played to the camera hasn't been ruled out. Don't sell it as impossible to fool.

## Where things are

```
client/src
  pages/              the website, sign-in, sign-up, set-up link
  features/staff/     what staff see: clock, shifts, hours, me
  features/manager/   what managers see: today, rota, staff, hours, sites, settings
  components/app/     pieces both share: shopfront, time card, page frame
  components/face/    the camera, the clock-in screen, the PIN pad
server
  routes/, routes.ts  the API
  lib/scheduling.ts   shifts, lateness and hours (all in the workplace's own time zone)
  lib/billing.ts      Stripe
  lib/email.ts        every email we send
  jobs/               daily tidy-up, missed clock-outs, seat count, billing emails
shared/               database tables, and rules the phone and server share
```

## Run it on your computer

Needs Node 20 or newer and a Postgres database.

```bash
npm install
cp .env.example .env     # then fill in DATABASE_URL and SESSION_SECRET
npm run db:push          # creates the tables. Local databases only, see below
npm run dev              # http://localhost:5000
```

Without Resend keys, sign-up and sign-in codes are printed in the terminal.

On Windows, if `NODE_ENV=production` is set for the whole computer, run `$env:NODE_ENV="development"` first, or npm leaves out the tools it needs to build.

Before pushing: `npm run check` and `npm run build` must both finish without errors.

## Changing the live database

**Don't run `db:push` against the live database.** It compares and guesses, and it can offer to delete things. Write the change as SQL, only ever adding, and run it in Neon before the new code goes out.

## Putting a new version live

Push to `main`. Railway builds it and swaps it in once `/api/health` answers. If something's wrong, open the last good deployment in Railway and choose Redeploy.

## Before the first real business uses it

- [ ] **ICO.** Pay the data protection fee. The law asks for it before handling people's data, paid product or not.
- [ ] **Legal.** Have the terms and the privacy notice checked.
- [ ] **Neon.** The free plan stops the database when its monthly allowance (100 hours of running time) is used up, and then nobody can clock in. Keep an eye on it in Neon and move to a paid plan before it gets close.

## Starting to charge

It's free for everyone until a setting called `CHARGING_FROM` exists in Railway. While it's free, nobody is asked for a card, nothing runs out, and the website, terms and settings say so.

When you're ready, do these first:

- [ ] **Stripe live mode.** Activate the Stripe account. In live mode, make one product with two prices per person: £3.50 a month, and £36 a year. Put the live secret key and both price ids in Railway.
- [ ] **Stripe live webhook.** Address `https://clockinpro.autostrata.ai/api/billing/webhook`, events: `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted`, `.paused`, `.resumed`, `.trial_will_end`, `invoice.paid`, `invoice.payment_failed`. Put its signing secret in Railway as `STRIPE_WEBHOOK_SECRET`.
- [ ] **Stripe customer portal** (live mode): allow card changes, invoices, cancelling, and switching between the two prices.

Then add `CHARGING_FROM` in Railway with a date at least 30 days away, such as `2027-03-01`. The site promises people that much notice. Once Railway has restarted:

- every manager who joined while it was free gets one email with the date, the price and what it would cost them,
- new businesses are asked for a card when they sign up, and their first payment is after 30 days or on that date, whichever is later,
- the prices come back on the website and in the terms.

Anyone who hasn't added a card by that date can't clock in until they do. Their hours stay. Take the setting away and it's free again.

## What gets deleted, and when

`server/jobs/tidy-up.ts` runs every day:

| What | When |
|---|---|
| Records of each check | after 12 months |
| Email codes | after 7 days |
| Old set-up and password links | 30 days after they run out |
| Face numbers | when the person deletes them, leaves, or hasn't used them for 12 months |

Clock-ins stay for as long as the workplace has an account, because employers have to keep pay records.
