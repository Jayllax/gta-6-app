# Bench workout

A private workout app for phone and computer: weekly strength and cardio levels, your own levels, workout plans, set ticking, rest timer, walk timer and history.

Plain HTML, CSS and JavaScript, with a small PHP file that handles login and saving. No build step, no database and nothing to install. Needs PHP 8.1 or newer.

## Files

| Path | What it is |
| --- | --- |
| `public/` | The website. Only this folder goes on the server. |
| `public/index.html` | The page |
| `public/css/style.css` | All styling. Colours are at the top. |
| `public/js/data.js` | Exercises, plans, plates, icons and colours. Edit this to change the content. |
| `public/js/app.js` | How the app works |
| `public/js/store.js` | Talks to the server |
| `public/api/index.php` | Login and saving |
| `public/data/` | Your password (hashed) and training data. Created on the server and never committed. |
| `public/sw.js` | Lets the app open without internet |

## Put it on Simply.com with PhpStorm

1. In PhpStorm, choose **File > New > Project from Version Control** and pick this repository.
2. Open **Settings > Build, Execution, Deployment > Deployment**, press **+** and choose **SFTP** or **FTP**. Use the details from Simply's control panel. If you use FTP, choose the encrypted option (FTPS).
3. On the **Mappings** tab, set the local path to the `public` folder in the project and the deployment path to `/public_html/workout`. The app then lives at `https://yourdomain/workout/`.
4. On the **Excluded Paths** tab, add the deployment path `/public_html/workout/data`, so an upload or sync can never delete your training data.
5. Right-click the `public` folder and choose **Deployment > Upload to**. Check that the hidden `.htaccess` file came along.
6. Create a `data` folder inside `workout` on the server if it is not there, and upload `public/data/.htaccess` into it once.
7. **Open the site straight away and choose your password.** The first person to open it chooses the password.

The domain must have HTTPS turned on. Login only works over HTTPS.

## Put it on the phone

Open the site in Safari, tap Share, then **Add to Home Screen**, and leave **Open as Web App** on.

## Try it on your own computer

    php -S localhost:8000 -t public

Then open http://localhost:8000. Without PHP the app also works, but saves only in that browser.

## Good to know

- **Forgot the password:** delete `data/auth.php` on the server and open the site again. Your training data stays.
- **Backup:** History > Your data > Download backup.
- **Photos:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain. **Font:** Figtree, SIL Open Font License (`public/fonts/OFL.txt`).
