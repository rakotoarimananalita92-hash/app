# Mpamaky PDF

Application famakiana PDF, mandeha amin'ny finday sy solosaina. Tsy alefa any amin'ny Internet ny PDF: ao amin'ny navigateur ihany no itehirizana azy.

- Manokatra PDF: safidio, na sintony eo amin'ny pejy, na zarao avy amin'ny application hafa (Android, rehefa voapetraka)
- Mitadidy ny PDF novakina farany sy ny pejy nijanonana
- Zoom (rantsantanana roa, bokotra, Ctrl + kodiarana), fikarohana teny, fanoroana, fomba alina
- PDF misy tenimiafina
- Azo apetraka ho application, ary mandeha na dia tsy misy Internet aza

## Fampandehanana

Tsy misy zavatra tokony hapetraka na atao « build ». Ilaina fotsiny ny serveur web:

```sh
python3 -m http.server 8000
```

dia sokafy ny http://localhost:8000.

Mba hampiasana azy amin'ny finday dia apetraho amin'ny hébergement HTTPS, ohatra GitHub Pages: **Settings → Pages → Deploy from a branch**. Rehefa misokatra ny pejy dia safidio ny « Ajouter à l'écran d'accueil ».

## Rafitra

| Rakitra | Asa |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Ny application |
| `store.js` | Fitahirizana ny PDF sy ny pejy (IndexedDB) |
| `sw.js` | Fandehanana tsy misy Internet; ampiakaro ny `VERSION` isaky ny misy rakitra ovaina |
| `vendor/pdfjs/` | [PDF.js](https://mozilla.github.io/pdf.js/) 6.5.438, build « legacy » (Apache 2.0) |
