// Tries colours, glow and finish on the broom. The same sums as engine/pictures.py, which writes the real pictures. Change both or neither.
// On top of that, things only the page does: light up the part under the mouse, build the broom from nose to tail, and show it as a drawing of light while Blender works.
import * as THREE from "three";

const LUM = [.2126, .7152, .0722];
const FINISH = { matte: 1, shiny: 2, metal: 3 };

export const show = { uReveal: { value: 99 }, uEdge: { value: new THREE.Color("#66aaff") }, uScan: { value: 0 }, uTime: { value: 0 } };

export function dress(material, part) {
  const u = {
    uColour: { value: new THREE.Color() }, uMix: { value: 0 }, uMean: { value: Math.max(part.colour.reduce((s, v, i) => s + v * LUM[i], 0), 1e-4) },
    uGlow: { value: -1 }, uOwn: { value: part.glow }, uGlowColour: { value: new THREE.Color() }, uTinted: { value: 0 }, uFinish: { value: 0 }, uHot: { value: 0 }, uLines: { value: part.lines ? 1 : 0 }, uWhere: { value: 0 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, show);
    shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 vBroom;\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\n vBroom = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform vec3 uColour, uGlowColour, uEdge;\nuniform float uMix, uMean, uGlow, uOwn, uTinted, uFinish, uHot, uLines, uWhere, uReveal, uScan, uTime;\nvarying vec3 vBroom;\nvoid main() {\n if (vBroom.z > uReveal) discard;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float bmLight = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)) / uMean;
        diffuseColor.rgb = clamp(mix(diffuseColor.rgb, uColour * min(bmLight, 3.), uMix), 0., 1.);
        diffuseColor.rgb *= 1. - uScan * .92;`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        if (uFinish == 1.) roughnessFactor = max(roughnessFactor, .85);
        if (uFinish == 2.) roughnessFactor *= .35;
        if (uFinish == 3.) roughnessFactor = clamp(roughnessFactor * .55, .12, 1.);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        if (uFinish == 1.) metalnessFactor = 0.;
        if (uFinish == 3.) metalnessFactor = 1.;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        if (uGlow >= 0. && uOwn > .02) {
          totalEmissiveRadiance *= uGlow / uOwn;
          if (uTinted > 0.) totalEmissiveRadiance = uGlowColour * max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
        } else if (uGlow >= 0. || uLines > 0.) {              // no light of its own: its picture says where it could glow
          float bmWhere = .5 * (.25 + .5 * min(bmLight, 1.5));
          #ifdef USE_EMISSIVEMAP
            if (uWhere > 0.) bmWhere = emissiveColor.r;
          #endif
          totalEmissiveRadiance = uGlowColour * max(uGlow, 0.) * bmWhere;
        }
        float bmRim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.5);
        totalEmissiveRadiance += uEdge * uHot * (.16 + bmRim * 1.6);
        totalEmissiveRadiance += uEdge * smoothstep(.16, 0., uReveal - vBroom.z) * 3.;
        if (uScan > 0.) {
          float sweep = fract(vBroom.z * .3 - uTime * .45), lines = smoothstep(.86, 1., sin(vBroom.y * 420.) * .5 + .5) + smoothstep(.93, 1., sin(vBroom.z * 130.) * .5 + .5);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, uEdge * (bmRim * 1.5 + lines * .28 + pow(sweep, 14.) * 2.4), uScan);
        }`);
  };
  material.customProgramCacheKey = () => "broom part";
  const put = (c = {}) => {
    u.uMix.value = c.colour ? c.strength ?? 1 : 0;
    if (c.colour) u.uColour.value.set(c.colour);
    u.uGlow.value = c.glow ?? -1;
    u.uTinted.value = c.glowColour ? 1 : 0;
    const g = u.uGlowColour.value;
    if (c.glowColour || c.colour) g.set(c.glowColour ?? c.colour); else g.setRGB(...part.colour);
    if (part.glow <= .02) {                                    // only the colour of the light: how bright it is, the slider says. White looks three times as bright as orange, so pale colours get less
      g.multiplyScalar(1 / Math.max(g.r, g.g, g.b, 1e-3));
      g.multiplyScalar(Math.min(1, .45 / Math.max(g.r * LUM[0] + g.g * LUM[1] + g.b * LUM[2], 1e-3)));
    }
    u.uWhere.value = part.lines && (c.where ?? (part.game ? "lines" : "all")) === "lines" ? 1 : 0;
    u.uFinish.value = FINISH[c.finish] ?? 0;
  };
  return { put, hot: (v) => { u.uHot.value = v; }, get isHot() { return u.uHot.value; } };
}
