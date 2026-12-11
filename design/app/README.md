# App mockup

A clickable picture of the calipers Mac app as planned: an agent hands over a link in chat, the
link opens as a tab, a sidebar of thumbnails lists the project's models, and each model has a 3D
view and, where it is printed, a Print view with a Print button.

Nothing in it is live. Every view is a still image and the controls only change which image
shows. Open `index.html` from a web server (`python3 -m http.server` in the repository root, then
`/design/app/`). A link can name a model and a view: `/design/app/#front-top/print`.

## Where the pictures come from

The models are the Home Soda Machine's.

- `img/*.3d.webp` and `img/*.thumb.webp`: `calipers render` on that project's exported scenes,
  with `--edges --no-fog`, the full views with `--transparent` and cropped around the part.
- `img/*.print.webp`: captured from that project's print playback pages, the backdrop keyed out.
