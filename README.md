# Level Up Life

A workout app for phone and computer, for you and the people you invite: weekly strength and cardio goals, your own goals (also split into steps), a level for each that rises and falls, reminders, 261 exercises with photos, ready-made plans, saved plans, a plan builder, random workouts, rest timer, cardio of any kind with distance and calories, a profile with body weight, and history. Works at home, at the gym or just for reminders.

Plain HTML, CSS and JavaScript, with a small PHP file that handles accounts and saving. No build step, no database and nothing to install. Needs PHP 8.1 or newer.

## Files

| Path | What it is |
| --- | --- |
| `public/` | The website. Only this folder goes on the server. |
| `public/index.html` | The page |
| `public/css/style.css` | All styling. Colours are at the top. |
| `public/js/data.js` | Exercises, ready-made plans, random workouts, icons and colours. Edit this to change the content. |
| `public/js/app.js` | How the app works |
| `public/js/badges.js` | The achievements and how the badges look. Edit this to add more. |
| `public/js/store.js` | Talks to the server |
| `public/js/i18n.js` | Languages, and the colours for the light look |
| `public/js/da.js` | All Danish texts |
| `public/js/look.js` | Sets language and light or dark before the page is drawn |
| `public/api/index.php` | Accounts, invites and saving. Limits are at the top. |
| `public/api/files.php` | Reading and writing the files in `data`. Used by the other two. |
| `public/api/push.php` | Encrypts and sends reminders |
| `public/api/words.php` | The Danish texts of the notifications |
| `public/api/remind.php` | Opened by a timer every few minutes. Sends the reminders that are due. |
| `public/privacy.html`, `privacy-da.html` | What is saved and who can see it. Read it, and change it if you change the app. |
| `public/data/` | Accounts (hashed passwords) and training data. Created on the server and never committed. |
| `public/sw.js` | Lets the app open without internet |

## Put it on Simply.com with PhpStorm

1. In PhpStorm, choose **File > New > Project from Version Control** and pick this repository.
2. Open **Settings > Build, Execution, Deployment > Deployment**, press **+** and choose **SFTP** or **FTP**. Use the details from Simply's control panel. If you use FTP, choose the encrypted option (FTPS).
3. On the **Mappings** tab, set the local path to the `public` folder **inside** the project. For a subdomain, the deployment path is the subdomain's folder, which Simply puts next to `public_html`, for example `/my-app`. For a folder on the main domain it is `/public_html/my-app`.
4. Right-click the `public` folder and choose **Deployment > Upload to**. Check that the hidden `.htaccess` files came along, both in the app's folder and in `data`.
5. **Open the site straight away and create your account.** The first account becomes the owner.
6. On the **Excluded Paths** tab, add the server path of the `data` folder, for example `/my-app/data`, so an upload or sync can never touch the saved training data.

To update later: **Git > Pull**, then upload the `public` folder again.

The domain must have HTTPS turned on. Login only works over HTTPS.

## Turn on reminders

1. In Simply's control panel, under **Website**, add a cronjob that opens `https://your-domain/api/remind.php` every 5 minutes. The app shows the exact address under **Settings > Reminders** until the timer runs.
2. Each person turns on notifications on their own phone under **Settings > Reminders**. On iPhone, the app must be opened from the Home Screen.

The keys for reminders are made by the server and saved in `data/push.php`. Without that file, everyone has to turn notifications on again.

## Put it on the phone

Open the site in Safari, tap Share, then **Add to Home Screen**, and leave **Open as Web App** on.

## Add an exercise or a plan

Everything is in `public/js/data.js`, with an explanation at the top of each list.

- **Danish:** add the same text with its Danish to `public/js/da.js`. Without it, the English text is shown.
- **Exercise:** add a line to its group and put two pictures in `public/img/`, named `<id>-1.webp` and `<id>-2.webp` (460 × 400 pixels). Never change or remove an id that people may have used, because their history points to it.
- **Plan:** add a line to `PLANS` with an id nobody else uses.

## Try it on your own computer

    php -S localhost:8000 -t public

Then open http://localhost:8000. Without PHP the app also works, but saves only in that browser.

## Good to know

- **Inviting people:** Settings > People > Make an invite link. A link works for 20 people and 14 days, and you can turn it off. Without a link, nobody can create an account, but anyone can try the app with everything saved on their own device.
- **Reminders only:** Settings > What you use switches strength and cardio off for that person. Nothing is deleted.
- **Sick or on holiday:** Freeze this week on the front page keeps every level from falling. Last week can be frozen from the Last week box.
- **Someone forgot their password:** Settings > People > New password link. It works once, for 2 days.
- **You forgot the owner password:** put an empty file named `reset-owner.txt` in the `data` folder on the server and open the site right away to choose a new one.
- **Backup:** Settings > Your data > Download backup. To back up everyone, download the `data` folder from the server and keep it private.
- **Privacy:** other people's training data is on your server. Do not open or share those files.
- **Photos:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain. **Font:** Figtree, SIL Open Font License (`public/fonts/OFL.txt`).
