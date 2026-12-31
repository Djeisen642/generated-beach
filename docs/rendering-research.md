# Rendering Research Notes

These references informed the beach's wave motion, water reflections, and sand texture treatment. The notes focus on practical implications for a real-time, procedural scene.

## Incoming waves and shoreline motion

A crest moves toward the shore only if phase rises monotonically in the direction of travel. Multiplying a depth-dependent wavenumber by world position breaks this: the depth gradient dominates and crests can stall or run backwards over a sandbar. The scene therefore measures phase from the shoreline, with a shoaling term that only ever increases, so crests bend to the coast, slow and bunch as they arrive. A broken wave then travels in as a bore from the break point, and the run-up starts as it reaches the sand.

On a sloping beach the shoreline moves almost ballistically under gravity: the uprush starts fast and slows to a stop, and the backwash starts from rest and speeds up. In the field the backwash also takes longer than the uprush (about 20 to 40 percent) and is slower at its peak. The swash uses two parabolas with a 43/57 split of the wave period.

The leading edge is uneven along the beach, so tongues of water arrive at slightly different times and reach different heights. Foam rides the front on the way up; on the way down it opens into holes, some is stranded on the sand and fades over a few seconds (open-ocean whitecap foam decays with time constants of roughly 2 to 5 s), and a thin line marks the highest reach. Sand left behind loses its gloss quickly and stays dark for longer.

Pace has two clocks. A wave arrives every 5.5 to 8.5 seconds, a common short-swell interval, but each one stays on the sand about 1.3 times as long (roughly 4 seconds up and 5 back), so the next lands while the last is still draining. Locking the two together reads as slow and mechanical. The break point sits 14 to 30 m out, so more than one broken wave can be on its way in. The main wave travels at the shallow-water speed sqrt(gh) for a depth of about a metre, about 3 m/s.

No two waves should match. Individual wave heights in a sea state follow roughly a Rayleigh distribution and tend to arrive in groups of about three. Each wave here draws its own height (run-up scales with about its square root), arrival time, slant and edge shape. Sets come every seven waves or so, which is much more often than the biggest real sets, a deliberate compression so that a short visit sees one.

Compare frames from the same seed over time when checking motion; a single screenshot cannot establish it.

## Sunlight and water reflections

The visible water reflection is a specular reflection of the environment. Surface orientation determines which parts of the sky and sun appear in the view, while Fresnel reflection becomes stronger at grazing angles. Small changes in surface slope can create bright, narrow sun glints, so the glint pattern should follow the light/view geometry rather than drift independently of the waves.

Cox and Munk measured sea-surface slopes from photographs of sun glitter and related the slope distribution to wind. This is a useful physical basis for varying glint spread with surface roughness, rather than treating the water as either a perfect mirror or uniformly glossy.

## Sand texture and filtering

Sand should be represented at several spatial scales: broad color variation, medium-scale grain or ripple structure, and restrained fine mineral detail. High-frequency detail that is too strong or inadequately filtered aliases into a pixelated pattern as the surface recedes. World-scale mapping, mipmaps, and anisotropic filtering reduce that instability; normal-map strength should remain subtle at grazing distance.

Wet sand also needs to respond to the moving swash boundary. Darkening alone can look like a stain; a modest reduction in roughness near the advancing waterline helps signal a thin reflective film. The wet region should share the water's run-up phase so the shoreline does not appear detached from the wave.

## References

- Coastal Wiki, [“Swash”](https://www.coastalwiki.org/wiki/Swash). Ballistic run-up and backwash duration.
- Wikipedia, [“Swash”](https://en.wikipedia.org/wiki/Swash). Uprush and backwash velocity through each phase.
- D. Pritchard and A. J. Hogg, [“On the transport of suspended sediment by a swash event on a plane beach”](https://people.maths.bris.ac.uk/~maajh/PDFPapers/CoastalSwash.pdf). Shen and Meyer shoreline trajectory.
- University of Hawaii Sea Level Center, [“Why do surf heights in Hawaii vary so greatly”](https://uhslc.soest.hawaii.edu/outreach/vary/why_surf_varies.html). Wave sets and the Rayleigh distribution.
- A. Callaghan et al., [“Observed variation in the decay time of oceanic whitecap foam”](https://data-ww3.ifremer.fr/BIB/Callaghan_etal_JGR2012.pdf), *JGR*, 2012. Foam decay times.

- Mark Finch, [“Effective Water Simulation from Physical Models”](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models), *GPU Gems*, Chapter 1. Practical wave-surface modeling and reflection techniques.
- C. Cox and W. Munk, [“Measurement of the Roughness of the Sea Surface from Photographs of the Sun’s Glitter”](https://doi.org/10.1364/JOSA.44.000838), *Journal of the Optical Society of America* 44(11), 838–850 (1954). Empirical sea-surface slope distributions and sun-glitter behavior.
- Matt Pharr, Wenzel Jakob, and Greg Humphreys, [“Texture Sampling and Antialiasing”](https://pbr-book.org/4ed/Textures_and_Materials/Texture_Sampling_and_Antialiasing), *Physically Based Rendering: From Theory to Implementation*, 4th edition. Texture filtering and sampling.
- NOAA Ocean Service, [“Why does the ocean have waves?”](https://oceanservice.noaa.gov/facts/wavesinocean.html). Wave generation and behavior in the ocean.
