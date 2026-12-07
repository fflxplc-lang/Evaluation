/**
 * Optional: rebuild assets/css/app.css after changing classes in the HTML/JS.
 *   npx tailwindcss@3 -c build/tailwind.config.js -i build/src.css -o assets/css/app.css --minify
 * (run from the project root). The site itself does NOT need Node to run.
 */
const path = require('path');
const root = path.join(__dirname, '..');
const v = (name) => `rgb(var(${name}) / <alpha-value>)`;

module.exports = {
  content: [
    path.join(root, 'index.html'),
    path.join(root, 'admin/index.html'),
    path.join(root, 'assets/js/*.js'),
  ],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        brand: {
          teal: v('--c-primary'),
          tealLight: v('--c-primary-light'),
          tealSurface: v('--c-primary-surface'),
          orange: v('--c-accent'),
          orangeHover: v('--c-accent-hover'),
          orangeSoft: v('--c-accent-soft'),
        },
      },
    },
  },
  plugins: [],
};
