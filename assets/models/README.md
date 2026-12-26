# APEX 3D models

The supplied BMW M3 E30 GLB is loaded locally by the hero, vehicle viewer,
and configurator:

- `free_bmw_m3_e30.glb` - shared exterior model

The viewers normalize model scale and center at runtime. The M440i fit ignores
isolated geometry outliers in the supplied export. A shared GLTF load avoids
downloading the 69.5 MB E30 file separately for each scene. The cockpit section
lazily loads `2022_bmw_m440i_gran_coupe.glb` as its own interactive model. That
model is attributed to Mixmamo.studio under CC BY 4.0 in the page.
The driving section retains its cinematic image to keep WebGL context usage low.

Recommended delivery:
- Draco-compressed GLB
- Automotive PBR materials
- Z-up or Y-up data exported consistently
- Exterior pivot centered on the vehicle

The supplied 2022 BMW M440i Gran Coupe model is available at:

- `2022_bmw_m440i_gran_coupe.glb`
