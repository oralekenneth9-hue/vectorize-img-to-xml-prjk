# Image to Alight Motion XML (Cloudflare Pages)

Deploy steps:
1. Push this folder to a GitHub repo.
2. Cloudflare dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git.
   - Build command: (leave empty)
   - Build output directory: public
3. Settings -> Variables and Secrets -> add
   - VECTORIZER_API_ID
   - VECTORIZER_API_SECRET (set type to Secret)
4. Deployments -> Retry deployment (so the variables take effect).

Layout:
- public/index.html  upload page
- functions/convert.js  POST /convert (Pages Function)
- lib/am.js  SVG -> Alight Motion XML converter
