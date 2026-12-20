# Gravipoulpe — choix de rendu

Les 345 entrées sont regroupées par usage. « Retenu » inclut les techniques déjà présentes. « Hors passe » recense les autres pistes, sans prétendre les avoir intégrées ou mesurées individuellement.

## Lighting

Ciel préfiltré, lumière principale fixe et éclairage doux orienté vers le visage. Les solutions de GI dynamique et de grandes quantités de sources alourdissent le calcul.

| Technique | Décision |
|---|---|
| Global Illumination (GI) | Hors passe |
| Real-time GI | Hors passe |
| Baked GI | Hors passe |
| Lightmaps | Hors passe |
| Light Probes | Hors passe |
| Irradiance Volumes | Hors passe |
| DDGI (Dynamic Diffuse Global Illumination) | Hors passe |
| Radiance Cache | Hors passe |
| Surfel GI | Hors passe |
| Voxel GI (VXGI) | Hors passe |
| Screen-Space GI (SSGI) | Hors passe |
| Lumen-style Hybrid GI | Hors passe |
| Multi-Bounce Indirect Light | Hors passe |
| Color Bleeding | Hors passe |
| Sky Light | Retenu |
| Skylight Occlusion | Hors passe |
| Bent Normals | Hors passe |
| Spherical Harmonics (SH) Lighting | Hors passe |
| Image-Based Lighting (IBL) | Retenu |
| HDRI Environment Lighting | Hors passe |
| Physical Sun & Sky | Hors passe |
| Directional Light | Retenu |
| Point / Spot / Rect / Area Lights | Hors passe |
| LTC Area Lights | Hors passe |
| IES Light Profiles | Hors passe |
| Light Functions / Gobos / Cookies | Hors passe |
| Emissive Lighting | Retenu |
| Practical Lights | Hors passe |
| Motivated Lighting | Hors passe |
| Three-Point Lighting | Retenu |
| Rim Light | Retenu |
| Bounce Card / Fill Light | Retenu |
| Light Portals | Hors passe |
| Clustered Forward / Deferred Lighting | Hors passe |
| Tiled Lighting | Hors passe |
| Many-Light Sampling | Hors passe |
| ReSTIR | Hors passe |
| MegaLights-style Stochastic Lighting | Hors passe |
| Light Leaking Prevention | Hors passe |
| Physically Based Light Units (Lux, Lumens, Candela) | Hors passe |
| Kelvin Color Temperature | Hors passe |
| Time-of-Day Lighting | Hors passe |

## Shadows & Occlusion

Une carte PCF fixe par arène, assombrissement calculé autour des obstacles et ombre douce sous les personnages au sol. Pas de deuxième rendu des personnages pour les ombres.

| Technique | Décision |
|---|---|
| Shadow Maps | Retenu |
| Cascaded Shadow Maps (CSM) | Hors passe |
| Cascade Blending | Hors passe |
| Virtual Shadow Maps | Hors passe |
| PCF Soft Shadows | Retenu |
| PCSS (Percentage-Closer Soft Shadows) | Hors passe |
| Contact Shadows | Hors passe |
| Screen-Space Shadows | Hors passe |
| Distance Field Shadows | Hors passe |
| Capsule Shadows | Hors passe |
| Ray-Traced Shadows | Hors passe |
| Cloud Shadows | Hors passe |
| Shadow Bias / Slope Bias | Retenu |
| Ambient Occlusion (AO) | Retenu |
| SSAO | Hors passe |
| HBAO+ | Hors passe |
| GTAO | Hors passe |
| Ray-Traced AO (RTAO) | Hors passe |
| Distance Field AO | Hors passe |
| Baked AO | Retenu |
| Specular Occlusion | Hors passe |
| Micro-Shadowing | Hors passe |
| Horizon-Based Occlusion | Hors passe |

## Reflections

Reflets spéculaires du ciel sur les matériaux du jeu. Les reflets locaux et les réflexions écran demanderaient des passes supplémentaires.

| Technique | Décision |
|---|---|
| Screen-Space Reflections (SSR) | Hors passe |
| Hi-Z SSR | Hors passe |
| Reflection Probes | Hors passe |
| Reflection Captures | Hors passe |
| Box-Projected / Parallax-Corrected Cubemaps | Hors passe |
| Planar Reflections | Hors passe |
| Ray-Traced Reflections | Hors passe |
| Hybrid Reflections (SSR + RT Fallback) | Hors passe |
| Stochastic SSR | Hors passe |
| Glossy Reflections | Retenu |
| Fresnel | Retenu |
| Specular Highlights | Retenu |
| Specular Anti-Aliasing | Hors passe |

## Ray Tracing & Path Tracing

Rastérisation WebGL avec Three.js. Pas de pipeline de lancer de rayons dans cette version.

| Technique | Décision |
|---|---|
| Hardware Ray Tracing | Hors passe |
| Ray Queries / Inline Ray Tracing | Hors passe |
| BVH (Bounding Volume Hierarchy) | Hors passe |
| TLAS / BLAS | Hors passe |
| RT Global Illumination (RTGI) | Hors passe |
| RT Reflections | Hors passe |
| RT Shadows | Hors passe |
| RT Translucency | Hors passe |
| RT Caustics | Hors passe |
| Path Tracing | Hors passe |
| Denoising | Hors passe |
| SVGF / Temporal Denoiser | Hors passe |
| NRD-style Denoising | Hors passe |
| Importance Sampling | Hors passe |
| Blue Noise Sampling | Hors passe |

## Materials & Surfaces

Matériaux Blender, couleurs des sommets et revêtements distincts pour le métal, la peau et les grips. Les simulations de surface supplémentaires ne sont pas prioritaires pour les silhouettes en combat.

| Technique | Décision |
|---|---|
| PBR (Physically Based Rendering) | Retenu |
| Metallic / Roughness Workflow | Retenu |
| Albedo / Base Color | Retenu |
| Normal Maps | Hors passe |
| Detail Normal Maps | Hors passe |
| Roughness Maps | Hors passe |
| Height Maps | Hors passe |
| Parallax Occlusion Mapping (POM) | Hors passe |
| Displacement | Hors passe |
| Tessellation | Hors passe |
| Micro-Displacement | Hors passe |
| Triplanar Mapping | Hors passe |
| Layered Materials | Hors passe |
| Material Blending | Hors passe |
| Vertex Color Blending | Hors passe |
| Height-Based Blending | Hors passe |
| Clear Coat | Retenu |
| Anisotropy | Hors passe |
| Sheen | Retenu |
| Thin-Film Iridescence | Hors passe |
| Subsurface Scattering (SSS) | Hors passe |
| Screen-Space Subsurface Scattering | Hors passe |
| Translucency | Hors passe |
| Two-Sided Foliage Shading | Hors passe |
| Transmission | Hors passe |
| Multi-Scatter Energy Compensation | Hors passe |
| GGX / Microfacet BRDF | Retenu |
| Detail Textures | Retenu |
| Texture Atlases | Hors passe |
| Trim Sheets | Hors passe |
| Tileable Textures | Hors passe |
| Texture Bombing / Anti-Tiling | Hors passe |
| Stochastic Texturing | Hors passe |
| Decals | Hors passe |
| Deferred Decals | Hors passe |
| Mesh Decals | Hors passe |
| Wear & Tear / Edge Wear | Hors passe |
| Weathering | Hors passe |
| Grime / Dirt Masks | Hors passe |
| Curvature Maps | Hors passe |
| Wetness / Rain Puddles | Hors passe |
| Snow Accumulation | Hors passe |
| Moss / Age Layers | Hors passe |
| Procedural Materials | Retenu |

## Geometry & Detail

Détail des poulpes activé sous 11 unités, conservé jusqu’à 14. Les armes sont arrondies dans Blender. Arènes compactes chargées localement. Pas de moteur de géométrie virtuelle.

| Technique | Décision |
|---|---|
| Level of Detail (LOD) | Retenu |
| HLOD (Hierarchical LOD) | Hors passe |
| Virtual Geometry (Nanite-style) | Hors passe |
| Meshlets / Cluster Culling | Hors passe |
| GPU-Driven Rendering | Hors passe |
| Indirect Draw | Hors passe |
| Instancing | Hors passe |
| Hierarchical Instanced Meshes | Hors passe |
| Impostors | Hors passe |
| Octahedral Impostors | Hors passe |
| Billboards | Retenu |
| Mesh Simplification | Retenu |
| Bevel / Chamfer Edges | Retenu |
| Weighted Normals | Hors passe |
| Smoothing Groups | Hors passe |
| Silhouette Detail | Retenu |
| Kitbashing | Hors passe |
| Modular Assets | Retenu |
| Frustum Culling | Retenu |
| Occlusion Culling | Hors passe |
| Hi-Z Occlusion | Hors passe |
| Distance Culling | Hors passe |
| Streaming | Hors passe |
| Virtual Texturing | Hors passe |
| Runtime Virtual Texturing | Hors passe |
| Mipmapping | Retenu |
| Texture Streaming | Hors passe |

## Atmosphere & Sky

Ciel sous-marin, brume et perspective atmosphérique. Pas de météo ou de simulation volumétrique supplémentaire.

| Technique | Décision |
|---|---|
| Physical Sky Atmosphere | Hors passe |
| Rayleigh Scattering | Hors passe |
| Mie Scattering | Hors passe |
| Aerial Perspective | Retenu |
| Height Fog | Hors passe |
| Exponential Height Fog | Hors passe |
| Volumetric Fog | Hors passe |
| Froxel Fog | Hors passe |
| God Rays / Light Shafts | Hors passe |
| Crepuscular Rays | Hors passe |
| Volumetric Clouds | Hors passe |
| Cloud Shadows | Hors passe |
| Sky Dome | Retenu |
| Star Field / Night Sky | Hors passe |
| Moonlight | Hors passe |
| Weather System | Hors passe |
| Rain / Snow Particles | Hors passe |
| Wind System | Hors passe |
| Dust / Haze | Hors passe |
| Heat Shimmer | Hors passe |

## Water

Brouillard sous-marin, aspect humide par les matériaux. Pas de surface océanique jouable.

| Technique | Décision |
|---|---|
| FFT Ocean | Hors passe |
| Gerstner Waves | Hors passe |
| Water Caustics | Hors passe |
| Underwater Fog | Retenu |
| Refraction | Hors passe |
| Foam | Hors passe |
| Shoreline Waves | Hors passe |
| Flow Maps | Hors passe |
| Depth-Based Water Color | Hors passe |
| Water Reflections | Hors passe |
| Wet Surfaces | Retenu |
| Ripples | Hors passe |

## Foliage & Nature

Décor de récif distribué avec une graine stable. Pas de végétation terrestre simulée.

| Technique | Décision |
|---|---|
| Foliage Wind Animation | Hors passe |
| Vertex Wind | Hors passe |
| Pivot Painter | Hors passe |
| Grass Instancing | Hors passe |
| Grass Interaction | Hors passe |
| Tree Impostors | Hors passe |
| Foliage Translucency | Hors passe |
| Leaf Backlighting | Hors passe |
| Alpha-to-Coverage | Hors passe |
| Dithered LOD Transition | Hors passe |
| Procedural Scattering | Retenu |
| Biome Rules | Hors passe |
| Ground Cover | Hors passe |
| Rocks & Debris Scattering | Hors passe |
| Terrain Blending | Hors passe |
| Landscape Layers | Hors passe |

## Post-Processing & Camera

Une passe finale avec exposition fixe, ACES, vignette et indicateurs de combat. HDR si pris en charge. Priorité à la netteté, sans halo, bruit ajouté ou flou de mouvement.

| Technique | Décision |
|---|---|
| HDR Rendering | Retenu |
| Tone Mapping | Retenu |
| ACES | Retenu |
| Filmic Tone Curve | Retenu |
| AgX | Hors passe |
| Color Grading | Retenu |
| LUTs | Hors passe |
| Auto-Exposure / Eye Adaptation | Hors passe |
| EV100 Exposure | Hors passe |
| Local Exposure | Hors passe |
| Bloom | Hors passe |
| Lens Flare | Hors passe |
| Anamorphic Flare | Hors passe |
| Depth of Field (DoF) | Hors passe |
| Bokeh | Hors passe |
| Motion Blur | Hors passe |
| Per-Object Motion Blur | Hors passe |
| Chromatic Aberration | Hors passe |
| Vignette | Retenu |
| Film Grain | Hors passe |
| Lens Distortion | Hors passe |
| Sharpening | Hors passe |
| Physical Camera (Aperture, Shutter, ISO) | Hors passe |
| Cine Camera | Hors passe |
| Focal Length / Sensor Size | Hors passe |
| Camera Shake | Hors passe |
| White Balance | Hors passe |

## Anti-Aliasing & Upscaling

Filtre spatial maison sur les contours et résolution interne adaptative. Pas de reconstruction temporelle, de génération de trames ou de suréchantillonnage MSAA en jeu.

| Technique | Décision |
|---|---|
| TAA (Temporal Anti-Aliasing) | Hors passe |
| TSR (Temporal Super Resolution) | Hors passe |
| DLSS | Hors passe |
| FSR | Hors passe |
| XeSS | Hors passe |
| MSAA | Hors passe |
| FXAA | Hors passe |
| SMAA | Hors passe |
| Temporal Reprojection | Hors passe |
| Jitter | Hors passe |
| Motion Vectors | Hors passe |
| Dynamic Resolution | Retenu |
| Frame Generation | Hors passe |

## Animation & Characters

Squelette commun aux deux niveaux de détail, tentacules FPS procéduraux. Les techniques de personnages humains et autres systèmes de rig ne sont pas nécessaires ici.

| Technique | Décision |
|---|---|
| Skeletal Animation | Retenu |
| Control Rig | Hors passe |
| IK (Inverse Kinematics) | Hors passe |
| Full-Body IK | Hors passe |
| Foot IK / Foot Placement | Hors passe |
| Motion Matching | Hors passe |
| Animation Blending | Hors passe |
| Blend Spaces | Hors passe |
| State Machines | Hors passe |
| Root Motion | Hors passe |
| Motion Warping | Hors passe |
| Procedural Animation | Retenu |
| Additive Animation | Hors passe |
| Ragdoll | Hors passe |
| Physical Animation | Hors passe |
| Cloth Simulation | Hors passe |
| Hair / Groom | Hors passe |
| Strand Hair | Hors passe |
| Facial Animation | Hors passe |
| Blend Shapes / Morph Targets | Hors passe |
| Eye Shading | Hors passe |
| Skin Shading | Retenu |
| Secondary Motion | Retenu |
| Retargeting | Hors passe |

## VFX & Physics

Gouttes et nuages d’encre, retours de dégâts. Pas de particules lumineuses ni de simulation de destruction.

| Technique | Décision |
|---|---|
| Particle Systems | Retenu |
| GPU Particles | Hors passe |
| Niagara-style VFX | Hors passe |
| Flipbook Textures | Hors passe |
| Soft Particles | Hors passe |
| Fluid Simulation | Hors passe |
| Smoke / Fire Simulation | Hors passe |
| Destruction | Hors passe |
| Fracture | Hors passe |
| Rigid Body Physics | Hors passe |
| Vehicle Physics | Hors passe |
| Soft Body | Hors passe |
| Debris | Hors passe |
| Impact Effects | Retenu |
| Screen-Space Effects | Retenu |

## Game Feel

Entrées mémorisées entre les pas physiques et ressorts de mouvement. Pas de changement des règles de combat dans cette passe graphique.

| Technique | Décision |
|---|---|
| Hit Stop | Hors passe |
| Screen Shake | Hors passe |
| Camera Lag / Smoothing | Retenu |
| Camera Look-Ahead | Hors passe |
| Coyote Time | Hors passe |
| Input Buffering | Retenu |
| Animation Canceling | Hors passe |
| Juice | Hors passe |
| Haptics / Rumble | Hors passe |
| Responsive Controls | Retenu |
| Easing Curves | Hors passe |
| Squash & Stretch | Retenu |
| Anticipation | Hors passe |
| Follow-Through | Hors passe |

## Audio

Conservation de la bande sonore et des sons en jeu. Pas de refonte audio dans cette passe graphique.

| Technique | Décision |
|---|---|
| Spatial Audio | Hors passe |
| HRTF | Hors passe |
| Occlusion / Obstruction | Hors passe |
| Reverb Zones | Hors passe |
| Convolution Reverb | Hors passe |
| Ambisonics | Hors passe |
| Procedural Audio | Retenu |
| Adaptive Music | Hors passe |
| Dynamic Mixing | Hors passe |
| Footstep Surface Detection | Hors passe |
| Doppler Effect | Hors passe |
| Ambient Soundscapes | Hors passe |

## World Building

Trois arènes, décors de récif et marquages au sol. Pas de nouveau système de monde ouvert.

| Technique | Décision |
|---|---|
| World Partition / Streaming | Hors passe |
| Open World Streaming | Hors passe |
| Procedural Content Generation (PCG) | Hors passe |
| Data Layers | Hors passe |
| Level Instances | Hors passe |
| Landscape Sculpting | Hors passe |
| Spline Tools | Hors passe |
| Road Generation | Hors passe |
| Set Dressing | Retenu |
| Environmental Storytelling | Hors passe |
| Composition | Retenu |
| Leading Lines | Retenu |
| Value Hierarchy | Hors passe |
| Color Scripting | Retenu |
| Silhouette Readability | Retenu |
| Scale Reference | Hors passe |
| Clutter / Props | Retenu |

## Performance

Mesure du temps moyen par image, des appels de dessin et des triangles. Fusion des décors et retrait de passes. Les mesures Chrome incluent le processeur et le rendu, sans isoler le temps GPU.

| Technique | Décision |
|---|---|
| Frame Budget | Retenu |
| GPU Profiling | Hors passe |
| Draw Call Batching | Retenu |
| Async Compute | Hors passe |
| Shader Caching | Hors passe |
| PSO Precaching | Hors passe |
| Variable Rate Shading | Hors passe |
| Overdraw Reduction | Retenu |
| Memory Streaming | Hors passe |
| Bindless Rendering | Hors passe |
| Render Graph | Hors passe |
