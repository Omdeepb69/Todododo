# Todo

A minimal todo app. No frameworks, no build step, no dependencies — just HTML, CSS and JavaScript.

## Features

- Add, complete, edit (double-click) and delete todos
- Filter by All / Active / Done
- Clear completed in one click
- Persists to `localStorage`, so your list survives a reload
- Keyboard friendly: `Enter` to add, `Enter` / `Esc` to save or cancel an edit

## Run it

Open `index.html` in any browser. That's it.

Or serve it locally:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup and layout |
| `style.css` | Styling (dark theme, responsive) |
| `app.js` | State, rendering and persistence |

## Notes

Data lives in your browser only, under the key `todo-app.items.v1`. Nothing is sent anywhere.
