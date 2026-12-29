# Putting NERV on your server

Everything runs on one server that you rent: the site, the API, the voice, the database and its backups. Docker keeps them apart, and one script, `deploy/nerv.sh`, does all the work. No other hosting service is involved.

The first time takes about half an hour, most of it waiting.

## What you need

| | What to choose | Why |
| --- | --- | --- |
| **Server** | Ubuntu 24.04, 2 processors, 8 GB of memory, 50 GB of disk or more, **in Mumbai** | Every spoken reply travels to the server and back, so distance is heard. Hostinger KVM 2 fits, and AWS works too: see [On AWS](#on-aws). For a few classes 4 GB of memory is enough, for a trial 2 GB. Debian 12 or 13 is fine as well. |
| **Domain** | A name such as `learn.example.com` | Browsers give a microphone only to a site with HTTPS. The certificate comes by itself. |
| **AWS account** | With Amazon Bedrock, Polly and Transcribe in your Region | The interviewer thinks, speaks and hears there. No key is needed on a server made as under [On AWS](#on-aws). Elsewhere, make a user with the same few permissions. |
| Gemini key | [aistudio.google.com](https://aistudio.google.com), optional | Takes over when Bedrock is down. Without it, interviews stop until it is back. |
| Email | Any SMTP account, optional | People can reset their own password, and administrators hear when something breaks. |
| Storage | Any S3 storage, recommended | A copy of every backup away from the server. |

How many students fit, all talking at the same moment:

- **The server:** 100 used a little more than half of one processor core in a test on this computer, with stand-ins for the AI services.
- **Hearing (Transcribe):** 25 people can be speaking at the same instant in a new account. Somebody in an interview speaks about half of the time, so that is about 50 students. Beyond that, ask for more under **Service Quotas**, "Concurrent streams". It costs nothing.
- **Voice (Polly):** 8 sentences may begin in the same second. Questions come from recordings and do not count.

## The first time

### 1. Point the domain at the server

At the company where you bought the domain, add an **A record** for the name, with the address of the server. If the server has an IPv6 address, add it as an **AAAA record**. If it has none, make sure there is no AAAA record.

At Cloudflare, set the record to **DNS only**, the grey cloud. Their proxy makes the whole class look like one or two visitors, and the voice takes a detour.

### 2. Sign in to the server and make a user of your own

```bash
ssh root@SERVER-ADDRESS
adduser nerv && usermod -aG sudo nerv
```

If you sign in with a key, let that user use it too:

```bash
rsync --archive --chown=nerv:nerv ~/.ssh /home/nerv
```

Sign out, and in again as `nerv`.

### 3. Get the code

The server only reads the code, so it gets a key that can do nothing else.

```bash
sudo apt-get update && sudo apt-get install -y git
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N "" && cat ~/.ssh/id_ed25519.pub
```

Add the line that appears at GitHub, in the repository under **Settings, Deploy keys**. Leave "Allow write access" off. Then:

```bash
git clone --branch merchant-navy git@github.com:team-ASKA/NERV.git nerv && cd nerv
```

### 4. Prepare the server, once

```bash
sudo bash deploy/server-setup.sh
```

It installs Docker, closes every port except yours and the two of the site, switches on security updates (with a restart at 03:30 when one needs it), adds swap and tunes the network for voice. With `--keys-only` it also turns off signing in to the server with a password, if a key of yours is there.

**Sign out and in again**, so that your user may use Docker.

### 5. Answer five questions and start

```bash
cd nerv
bash deploy/nerv.sh init
bash deploy/nerv.sh up
```

`init` asks for the domain, a contact for people who cannot sign in, and the two keys. It makes all the passwords itself and writes everything to `.env.production`.

> **Copy `.env.production` to a password manager now.** Without `BACKUP_PASSPHRASE` nobody can open the backups that are sent away. Without `APP_SECRET` the administrators' authenticator apps stop working after a move to another server.

### 6. Make yourself administrator, and check

```bash
bash deploy/nerv.sh admin you@example.com "Your name"
bash deploy/nerv.sh check
```

The first prints a link where you choose a password and connect an authenticator app. The second uses every service once and says in words what is not ready. The same check is on the page **Health**, under "Is it ready for a class?".

### 7. Before the first student

1. **Questions:** read and approve them on the pages **Questions** (interviews) and **Test questions** (the written test). A live site never asks a question that nobody has approved. Interviews start as soon as there are enough for a drill, and each written paper as soon as there are enough for every subject. `check` names what is still closed.
2. **Institute:** add it on the page **Institutes**, with its number of seats, devices for each student, and interviews a day. You get a link for its owner.
3. **The wording:** what students agree to is in `shared/legal.ts`, together with the page `/privacy`. See "For the adviser" in [README.md](README.md).
4. **Fair play:** the owner chooses on the page **Institute** what is checked during an interview. It starts with leaving the page always, and the camera in full mocks.
5. **The voices:** listen to one company room. The captain and the chief engineer have voices of their own: `POLLY_VOICE_CAPTAIN` and `POLLY_VOICE_CHIEF` in `.env.production`. Choose others from Amazon Polly's list if they do not fit, and keep to the faces: the captain is a man, Aria and the chief engineer are women.

If you approved questions on your own computer, bring them along instead of doing it twice:

```bash
npm run cli -- content-export content.json          # on your computer
bash deploy/nerv.sh content-import content.json     # on the server, after copying the file
```

## On AWS

A server at AWS works in the same way. The file [deploy/aws.yaml](deploy/aws.yaml) makes everything around it in one go: the server, an address that stays, a private bucket for the copies of the database, and an email before a month gets expensive. Only the site can be reached. You open a terminal from the AWS console, without SSH and without a password.

| Size | Memory | A month in Mumbai, with disk and address | 100 dollars of credit last |
| --- | --- | --- | --- |
| `t3.small` | 2 GB | about 23 dollars | about 4 months |
| `t3a.medium`, the usual choice | 4 GB | about 24 dollars | about 4 months |
| `c7i-flex.large` | 4 GB, faster | about 68 dollars | about 6 weeks |

These are the prices of 28 December 2026, without tax. An account on the AWS **Free plan** may not use `t3a.medium`: choose `t3.small` for a trial week. The credit also pays for the AI services: see [What the AI costs](#what-the-ai-costs).

1. **Make the server.** In the AWS console choose the region **Asia Pacific (Mumbai)** and open **CloudFormation**. Create a stack with new resources, upload `deploy/aws.yaml`, and call it `nerv`. Fill in your email address, tick the box about IAM resources on the last page (that is the server's own small role), and wait about three minutes.
2. **Point the domain at it.** The tab **Outputs** shows the address for the A record, as in step 1 above. There is no AAAA record.
3. **Open the terminal.** The link is under **Outputs** too. If it says that the server is not connected, wait two minutes. Then:

```bash
sudo -iu nerv
cat ~/.ssh/id_ed25519.pub
```

4. **Go on with step 3 above.** The key exists already: add the line you see at GitHub, then `git clone`. After step 4 type `exit` and `sudo -iu nerv` again instead of signing out.
5. **Between `init` and `up`,** open the settings with `nano .env.production` and put in the three `S3_` lines that are under **Outputs**. The two keys stay empty, because the server uses its own role. It may use the AI services and add copies. It can neither read nor delete the copies.

Later: another size is a change of the stack, and the site is away for about two minutes. The disk is made larger in the EC2 console. To delete the stack, first switch off the termination protection of the server. The bucket with the copies stays.

### Never pay more than the credits

An account on the paid plan goes on after the credits and sends a bill. Four things prevent that:

1. **The spend limit of AWS itself.** At [settings.aws.com](https://settings.aws.com), under **Billing**, **Cost by project**, choose **Set limit**. It counts use before credits. At the limit AWS pauses the whole project. Raise the limit within 90 days, or AWS deletes the data. Only the owner can set it. An account of the older, advanced kind does not have it.
2. **`deploy/aws-stop.yaml`,** a second stack beside `nerv`. It stops the server when more than 1 dollar was not paid by credits, or when the total use reaches the amount you choose. AWS counts costs a few times a day, so it can be about a day late. A stopped server still costs its disk and its address, about 7 dollars a month.
3. **No paid processor time.** A new server of the kinds `t3` and `t3a` may borrow processor time for money. Switch that off: `aws ec2 modify-instance-credit-specification --instance-credit-specification InstanceId=THE-SERVER,CpuCredits=standard`.

4. **`AI_DAILY_LIMIT` in `.env.production`.** The app adds up what the AI services cost. Above this many rupees in a day no interview begins until midnight, and at a quarter more everything that costs money stops. It starts at 1,000.

An account from the new, simple sign-up of AWS may use one region only, which AWS chose. If that is not Mumbai, every reply takes longer.

Email through Amazon SES is one line. In the password, write `%2F` for `/` and `%2B` for `+`:

```
SMTP_URL=smtps://USER:PASSWORD@email-smtp.ap-south-1.amazonaws.com:465
```

A new SES account may only write to addresses that it has confirmed, until Amazon has approved it.

## What the AI costs

Prices of Sydney on 30 December 2026. Use was measured with test students who answer for 25 to 35 seconds. Real ones may talk twice as long, and hearing is most of the cost, so look at the page **Usage** after the first week.

| | Hearing | Voice | Thinking and marks | Together |
| --- | ---: | ---: | ---: | ---: |
| Daily drill | ₹2.34 | ₹0.51 | ₹0.26 | about ₹3 |
| Single round | ₹5.25 | ₹0.88 | ₹0.58 | about ₹7 |
| Full mock | ₹8.62 | ₹1.42 | ₹0.74 | about ₹11 |

A student who does everything in the course costs about 0.41 dollars a week, and the server about 6 dollars a week for everybody together. `node docs/research/course-model.mjs` works it out for any number of students.

## Another language model

`BEDROCK_LIVE_MODEL` is the model that talks with the student, `BEDROCK_MODEL` the one that marks. Names that begin with `global.`, such as `global.openai.gpt-6-luna`, have to be allowed by AWS for the account first. Until then `check` says so, and the other models answer.

Any other service that speaks the OpenAI way can stand behind Bedrock: fill in `LLM_URL`, `LLM_KEY` and `LLM_MODEL`. If answers go to a company that the page `/privacy` does not name, that sentence in `shared/legal.ts` has to say so.

## New versions by themselves

Every push to GitHub runs the checks in `.github/workflows/ci.yml`: types, style, build, all tests on both databases, and one installation from nothing. After a push to `main` or `merchant-navy` has passed them all, the last step, **live**, puts that commit on the server: backup, build, start, and back to the old version if the new one does not start. A pull request is checked but never put on the server.

No key of AWS is kept at GitHub. `deploy/aws-github.yaml` made a role that only this repository can use, only from those two branches, and only for one fixed script. Whoever may push there can change the live site, so protect the branch under **Settings, Branches** when more people join.

The repository can be private: the server has no key to it and needs none. GitHub leaves each new version in a closed bucket, the server fetches it from there within the hour, and after two days it is gone. `git pull` on the server itself therefore does not work, and is not needed.

For another server: make a stack from that file and put its outputs into the job `live`. The folder on the server has to be a clone of the repository.

## Later

| Command | What it does |
| --- | --- |
| `bash deploy/nerv.sh update` | Makes a backup, gets the new version and the security updates of Postgres, Caddy and Node, and starts it. If it does not start, the old one comes back by itself. |
| `bash deploy/nerv.sh status` | What is running, the latest backups, free disk |
| `bash deploy/nerv.sh check` | Everything once, in words |
| `bash deploy/nerv.sh logs app` | The log of the app. Names and answers are never in it. |
| `bash deploy/nerv.sh reset someone@example.com` | A new password link, also for a mobile number |
| `bash deploy/nerv.sh reset you@example.com --second-factor` | The same after a lost phone: also removes the authenticator app |
| `bash deploy/nerv.sh up` | After a change in `.env.production`: puts it into use |
| `bash deploy/nerv.sh psql` | Opens the database |

**Run `update` once a month,** also when there is nothing new from us, because of those security updates. Ubuntu installs its own at night. For Docker itself: `sudo apt-get update && sudo apt-get upgrade`, while the site keeps running.

**An update in the middle of a class** takes about three seconds of silence. Interviews go on where they were, and nothing that was said is lost. It is still kinder to do it in the evening.

## Backups

They work without being set up.

- Every six hours a copy of the whole database goes to `backups/`. Every one is kept for two days, then one a day for two weeks, then one a week until it is 60 days old.
- Once a week the newest one is really restored, into a database of its own, and counted. The result is on the page **Health**.

### A copy away from the server

A server can disappear with everything on it. Make a bucket at any S3 storage (Cloudflare R2, Backblaze B2 and AWS all work), then fill in the five `S3_` lines of `.env.production` and run `bash deploy/nerv.sh up`. Copies are encrypted before they leave. If the server is at AWS too, the bucket is there already and needs no key.

Two settings at the storage service matter:

- **Delete files after 60 days.** NERV never deletes there, and the page `/privacy` promises that a deleted student is gone from the last copy after two months.
- **A key that may only write to this bucket,** so that somebody who takes over the server cannot delete the copies.

### Going back

```bash
bash deploy/nerv.sh restore nerv-20270115T020000Z.dump
bash deploy/nerv.sh undo-restore       # if that was a mistake
```

### Moving to another server, or starting again after a loss

1. Do steps 1 to 4 on the new server.
2. Instead of `init`, put your saved `.env.production` in the folder. Then `bash deploy/nerv.sh up`.
3. Copy the newest backup to the server, from the old one or from the storage service, and restore it. A file that ends in `.gpg` needs nothing more:

```bash
bash deploy/nerv.sh restore /home/nerv/nerv-20270115T020000Z.dump.gpg
```

## A database hosted elsewhere

You can keep Postgres 17 with a provider instead, for example Amazon RDS in Mumbai. Put its address in `.env.production` before the first `up`, and NERV leaves out its own database and backups:

```
DATABASE_URL=postgres://nerv:PASSWORD@HOST:5432/nerv?sslmode=verify-full
DATABASE_CA_FILE=/home/nerv/provider-ca.pem
```

- The second line is for providers with a certificate of their own, such as RDS and DigitalOcean. They offer the file for download.
- Use the direct address, not the one of a connection pooler.
- Keep it in the same city as the server. Every page and every answer waits for it.
- Give NERV a user of its own that owns only this database, and switch on backups at the provider.

## When something is wrong

Start with `bash deploy/nerv.sh check`. It names most of these itself.

| What you see | What to do |
| --- | --- |
| The site does not open, or has no valid certificate | Does the domain point here? Are ports 80 and 443 open in the control panel of the server company too? `bash deploy/nerv.sh logs caddy` says why a certificate was refused. |
| The interviewer has another voice than before | Amazon refused or did not answer. The page Health says why. After you have put it right, press "Check now" there. |
| Replies became slow, or come without a remark on the answer | The page Health says which service is at its limit. Raise it under Service Quotas in the AWS console. |
| "The spending limit for today is reached" | `AI_DAILY_LIMIT` in `.env.production`. Raise it and run `up`, or wait until midnight. |
| "Interviews cannot start until more questions are approved" | Approve more questions of the kind it names. |
| A student cannot sign in | Their teacher opens their page and makes a password link. A new phone is allowed there too. |
| You lost the phone with the authenticator app | `reset` with `--second-factor`, see above |
| Docker cannot make the network, and talks about IPv6 | Put `WEB_IPV6=false` in `.env.production` and run `up` again. |
| The disk is full | `docker system prune` removes what is no longer used. The backups are in `backups/`. |

## Try it without a server

`bash deploy/drill.sh` starts all of this on your own computer, on a copy that it throws away: it breaks an update on purpose, damages a backup, restores one, and says what passed. It needs Docker and about three minutes, and it touches nothing else. The same drill runs on GitHub for every change.
