# Diagnosis Guide

The current build shows only grass floating in sky with no terrain/ocean visible.

## Check these in browser console:

1. Open `http://localhost:5174` (or 5173)
2. Open DevTools console (F12)
3. Look for:
   - Any red errors (shader compilation, WebGL errors)
   - The debug output lines starting with `[generated-beach]`
   - Specifically check: "Terrain visible", "Ocean visible", "Camera pos"

## Possible causes:

1. **Shader compilation failure** - Would show as WebGL errors in console
2. **Terrain/ocean positioned wrong** - Check if camera Y matches terrain Y range
3. **Material alpha/transparency bug** - Meshes exist but render invisible
4. **Geometry generation bug** - vertexCount would be 0 or NaN

## Quick tests:

In browser console, run:
```js
// Check if meshes exist
window.THREE_SCENE = document.querySelector('canvas').__THREE__
// This won't work without exposing scene, but we can add it

## To help debug:

Please copy/paste the full browser console output here so I can see what's actually failing.
