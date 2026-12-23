# Clock-In Pro

A time clock on the phones a team already carries. Staff clock in from inside the workplace's boundary, with a face check or a PIN. Managers get the rota, who's in, who's late, and hours ready for payroll.

Live at [clockinpro.autostrata.ai](https://clockinpro.autostrata.ai).

## How it works

1. A manager signs up and confirms their email with a code. No card: it's free until `CHARGING_FROM` is set (see "Starting to charge").
2. They add a site (postcode, pin and boundary) and their staff. Each person gets a set-up link or QR code.
3. The person opens it on their phone: password, then face or PIN. Nothing to install.
4. From then on: open, tap Clock in, look at the camera. The server decides.
5. Breaks start with a tap and end with the same check as clocking in. Settings says whether they're paid, unpaid or not recorded, and the hours and the payroll file follow.

### The face check

The phone only guides ("a bit closer", "turn your head left") and takes two pictures: one straight, one turned to a side the server picks at random. The server (`server/lib/face/`) checks that:

- it's a person and not a photo or a screen,
- the head really turned (a flat picture stays flat),
- nothing covers the face,
- it's the same person who set the account up.

Pictures are measured and dropped, never saved. What's kept is a list of numbers. A PIN is always offered instead, and a workplace can switch the face check off in Settings.

It runs in a process of its own (`server/lib/face/index.ts`), which starts when someone opens the camera and stops after five quiet minutes. It needs about half a gigabyte while it runs, and memory is most of what hosting costs.

The limits are at the top of `server/lib/face/check.ts`. The models, their licences and what we changed are in `server/face-models/README.md`.

**What it can't promise:** no face check on an ordinary phone camera stops everything. A good video of the right person played to the camera hasn't been ruled out. Don't sell it as impossible to fool.

### Where someone is

A site is a point on the map and a distance around it. The manager types a postcode, which postcodes.io turns into a place as soon as it's complete, or presses "I'm there now", which fills the postcode in and keeps the exact spot. Then they slide the map until the pin is on the door. When someone clocks in or comes back from a break, their phone sends where it is and how sure it is. The server measures the distance: inside the boundary they're in, outside it they're told how far away they are. Leaving always works, but a clock-out far from work is flagged. People with no site can clock in from anywhere.

The map pictures come from OpenStreetMap, which is free and asks not to be used heavily. Only managers see the map, and only when setting up a site. If it ever stops answering, the postcode and "I'm there now" still work.

### The demo and the film

`/demo` gives anyone their own copy of a made-up café (`server/lib/demo-cafe.ts`), built around the time they open it so there's always somebody in, somebody late and somebody missing. It can't email anyone, keep a face or a picture, or be signed in to from outside. Copies are deleted when people leave, or within a day. `/film` is the film on its own page, for links in emails.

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
  lib/billing.ts      who pays, how much and when
  lib/stripe.ts       the two Stripe accounts, and what each needs to have
  lib/demo.ts         the made-up café
  lib/email.ts        every email we send
  jobs/               daily tidy-up, missed clock-outs, seat count, billing emails
shared/               database tables, the price, and rules the phone and server share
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

### The price

It's in one place, `shared/price.ts`. Change the numbers there and the website, the emails, the terms and Stripe all follow: a new price is made in Stripe by itself, and anyone already paying stays on the old one. It can be so much a person, or one price for up to a number of people and then so much for each extra one.

### What Stripe needs

One thing: the live secret key (`sk_live_…`), pasted into Railway as `STRIPE_LIVE_KEY`. When the app restarts it finds or makes the product, the two prices, the page where customers manage their card, and the address Stripe sends its news to. The log says `[stripe] The live account is ready`, or what went wrong. Until `CHARGING_FROM` is set, nothing is charged.

Stripe's messages are never believed as they arrive. Only their number is used, to ask Stripe what happened, so there's no second secret to look after.

`STRIPE_SECRET_KEY` holds the sandbox key (`sk_test_…`). On the live site it's only used by our own workplace, the one that signed up with the address in `shared/company.ts`. Its Settings page has "Practise paying": the same card page, invoices and cancelling a customer gets, with Stripe's pretend card 4242 4242 4242 4242. It's never charged and never stopped. Don't practise with a real card on the live account: Stripe's terms don't allow it.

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
| Demo cafés | when people leave them, or after a day |
| Face numbers | when the person deletes them, leaves, or hasn't used them for 12 months |

Clock-ins stay for as long as the workplace has an account, because employers have to keep pay records.
