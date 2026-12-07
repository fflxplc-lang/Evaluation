# RM Ownership & Performance Scorecard

A questionnaire for Relationship Managers with an admin console.

- **Questionnaire** (`/`): participants answer every question (all mandatory), enter their full name (mandatory), see their scorecard and can download it as a PDF.
- **Admin** (`/admin`): sign in, then use
  - **Dashboard**: every participant's name, score, tier, and their answer to each question. Search, filter by link, tier or date, and export to CSV (Excel).
  - **Setup**: questions, pillars and points; rating scale and result tiers; result page sections and wording; form links; branding; admin password.

Built with plain PHP 8 + MySQL. It runs on Hostinger shared hosting with no Node.js or build step.

---

## Default admin login

| User ID | Password    |
|---------|-------------|
| `Admin` | `Admin!123` |

**Change it right after your first sign-in** (Setup → General & Security). This login is the only thing protecting every participant's answers, and until you change it the console shows a warning. Failed sign-ins are locked for 15 minutes after 5 attempts.

---

## Deploy on Hostinger with GitHub

### 1. Push the code to GitHub
```bash
cd rm-scorecard
git init
git add .
git commit -m "RM Scorecard"
git branch -M main
git remote add origin https://github.com/<your-account>/rm-scorecard.git
git push -u origin main
```
A **private** repository is recommended. `includes/config.php` (your database password) is in `.gitignore`, so it never goes to GitHub.

### 2. Create the database (hPanel)
hPanel → **Databases → MySQL Databases** → create a database and user, and note the **database name, user and password** (Hostinger adds a prefix such as `u123456789_`).

### 3. Deploy from GitHub (hPanel)
hPanel → **Advanced → GIT** → add your repository, branch `main`, install path empty (= `public_html`) or a sub-folder such as `scorecard`. Click **Deploy**.
For a private repo, add the SSH key hPanel shows to GitHub → *Repo → Settings → Deploy keys*. Turn on **Auto deployment** if you want every push to go live.

### 4. Add your database details (once, on the server)
hPanel → **File Manager** → `public_html/includes/` → copy `config.sample.php` to **`config.php`** → edit it:
```php
'driver' => 'mysql',
'mysql'  => [
    'host'     => 'localhost',
    'database' => 'u123456789_scorecard',
    'username' => 'u123456789_admin',
    'password' => 'your-db-password',
],
```
Git deployments don't touch this file, because it isn't in the repository.

### 5. Install
1. Enable **SSL** for your domain (hPanel → Security → SSL). The site redirects to HTTPS.
2. Open `https://your-domain.com/install.php`. It creates the tables and loads the 10 default questions.
3. **Delete `install.php`** from the server (File Manager). It refuses to run a second time, but deleting it is safer. It will come back on your next Git deploy; it stays harmless because it won't run again once installed, but you can also delete it from the repo after the first install.
4. Go to `https://your-domain.com/admin/`, sign in, **change the password**, then copy your questionnaire link from **Setup → Form Links**.

---

## How scoring works
Each question earns `(rating ÷ number of rating options) × its points`.
With the default 1–5 scale and 5 points per question, a rating of 4 earns 4 points, so the total is out of 50, the same as the original scorecard.
Tiers are matched by **percentage** (default: 84%+ Role Master, 60%+ Steady Performer, else Activity Trap), so they keep working when you add questions or change points.

Scores are calculated on the **server**, so participants can't tamper with them. Every submission stores its own copy of the questions and answers, so editing or deleting a question later never changes past results.

## Form links
Generate one link per branch, team or batch in **Setup → Form Links**. Submissions are tagged with the link, so you can filter the dashboard by it. You can switch a link off, close the whole questionnaire, or allow access **only** through generated links.

## File overview
```
index.html            Questionnaire page
admin/index.html      Admin console (login, Dashboard, Setup)
api/public.php        Questionnaire API (load questions, submit, save commitment)
api/admin.php         Admin API (session login + CSRF protection)
includes/bootstrap.php  Database, settings, scoring
includes/defaults.php   Default questions & settings (used by install.php)
includes/config.sample.php  Copy to config.php
install.php           One-time installer – delete after use
assets/css/app.css    Pre-built Tailwind CSS (no CDN, no warning)
assets/js/*.js        Page scripts
assets/vendor/        html2canvas + jsPDF for the PDF download (served locally)
build/                Optional: Tailwind config to rebuild app.css
```

## Changing the design classes (optional)
The CSS is pre-built. Rebuild it only if you add new Tailwind classes to the HTML/JS:
```bash
npx tailwindcss@3 -c build/tailwind.config.js -i build/src.css -o assets/css/app.css --minify
```

## Local test without MySQL
Set `'driver' => 'sqlite'` in `includes/config.php`, then:
```bash
php -S localhost:8000
# open http://localhost:8000/install.php, then http://localhost:8000/admin/
```
