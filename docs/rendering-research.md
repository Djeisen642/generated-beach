# Rendering Research Notes

These references informed the beach's wave motion, water reflections, and sand texture treatment. The notes focus on practical implications for a real-time, procedural scene.

## Incoming waves and shoreline motion

For a travelling wave with phase `k · x - ωt`, a fixed crest advances in the direction of its wave vector as time increases. The direction must be checked against the camera and shoreline in world space; a surface that only changes color or noise can look animated without conveying shoreward travel.

Wave height and period are separate design controls. Moderate-height waves can still feel active when their crests and swash have clear, phase-consistent motion. In shallow water, waves change as depth decreases and eventually break; the beach run-up should read as the continuation of the incoming crest, not as an independently moving texture.

The current scene keeps the dominant wave direction shoreward, uses a faster phase cadence without increasing wave height, and phase-aligns the shoreline run-up peak to the primary crest at a reference breaker distance. The swash envelope accounts for the falling phase: it rises quickly on approach and holds more of its run-up during the longer retreat. Compare frames from the same seed over time when checking travel direction; a single screenshot cannot establish motion.

## Sunlight and water reflections

The visible water reflection is a specular reflection of the environment. Surface orientation determines which parts of the sky and sun appear in the view, while Fresnel reflection becomes stronger at grazing angles. Small changes in surface slope can create bright, narrow sun glints, so the glint pattern should follow the light/view geometry rather than drift independently of the waves.

Cox and Munk measured sea-surface slopes from photographs of sun glitter and related the slope distribution to wind. This is a useful physical basis for varying glint spread with surface roughness, rather than treating the water as either a perfect mirror or uniformly glossy.

## Sand texture and filtering

Sand should be represented at several spatial scales: broad color variation, medium-scale grain or ripple structure, and restrained fine mineral detail. High-frequency detail that is too strong or inadequately filtered aliases into a pixelated pattern as the surface recedes. World-scale mapping, mipmaps, and anisotropic filtering reduce that instability; normal-map strength should remain subtle at grazing distance.

Wet sand also needs to respond to the moving swash boundary. Darkening alone can look like a stain; a modest reduction in roughness near the advancing waterline helps signal a thin reflective film. The wet region should share the water's run-up phase so the shoreline does not appear detached from the wave.

## References

- Mark Finch, [“Effective Water Simulation from Physical Models”](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models), *GPU Gems*, Chapter 1. Practical wave-surface modeling and reflection techniques.
- C. Cox and W. Munk, [“Measurement of the Roughness of the Sea Surface from Photographs of the Sun’s Glitter”](https://doi.org/10.1364/JOSA.44.000838), *Journal of the Optical Society of America* 44(11), 838–850 (1954). Empirical sea-surface slope distributions and sun-glitter behavior.
- Matt Pharr, Wenzel Jakob, and Greg Humphreys, [“Texture Sampling and Antialiasing”](https://pbr-book.org/4ed/Textures_and_Materials/Texture_Sampling_and_Antialiasing), *Physically Based Rendering: From Theory to Implementation*, 4th edition. Texture filtering and sampling.
- NOAA Ocean Service, [“Why does the ocean have waves?”](https://oceanservice.noaa.gov/facts/wavesinocean.html). Wave generation and behavior in the ocean.
