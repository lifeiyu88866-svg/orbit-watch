import { describe, expect, it } from 'vitest';
import {
  COSMIC_MAX_AU,
  COSMIC_MIN_AU,
  COSMIC_DEEP_OBJECTS,
  COSMIC_LAYER_MAX_LY,
  COSMIC_LAYERS,
  COSMIC_STOPS,
  DEEP_SPACE_PROBES,
  EARTH_REF_J2000,
  LY_IN_AU,
  OBSERVABLE_UNIVERSE_GLY,
  OUTER_SOLAR_BANDS,
  OUTER_SOLAR_MAX_AU,
  cosmicAUForSlider,
  cosmicDeepLabels,
  cosmicLabels,
  cosmicLayerPosition,
  cosmicLogRadius,
  cosmicSliderForAU,
  formatCosmicDistance,
  icrsToGalacticDeg,
  icrsToSceneVec,
  j2000EclipticToSceneVec,
  outerSolarLabels,
  outerSolarScenePosition,
  outerSolarSceneRadius,
  suggestedCosmicCameraFar,
} from '../src/orbit/cosmic-scale';

const LANGS = ['en', 'zh', 'ja', 'ko', 'ru', 'es', 'pt', 'fr'] as const;
const HAN = /[\u4e00-\u9fff]/;

describe('cosmic-scale', () => {
  it('maps distances monotonically and round-trips through log10 slider space', () => {
    expect(cosmicSliderForAU(COSMIC_MIN_AU)).toBeCloseTo(0, 8);
    expect(cosmicSliderForAU(COSMIC_MAX_AU)).toBeCloseTo(100, 8);
    expect(cosmicSliderForAU(Number.NaN)).toBe(0);
    expect(cosmicAUForSlider(-10)).toBeCloseTo(COSMIC_MIN_AU, 8);
    expect(Math.abs(cosmicAUForSlider(150) - COSMIC_MAX_AU) / COSMIC_MAX_AU).toBeLessThan(1e-12);

    let prev = -1;
    for (const stop of COSMIC_STOPS) {
      const s = cosmicSliderForAU(stop.radiusAU);
      expect(s).toBeGreaterThan(prev);
      prev = s;
      const back = cosmicAUForSlider(s);
      expect(Math.abs(back - stop.radiusAU) / stop.radiusAU).toBeLessThan(1e-6);
    }
    expect(COSMIC_STOPS.map((s) => s.id)).toEqual([
      'pluto',
      'heliopause',
      'oort',
      'proxima',
      'galactic-center',
      'milky-way',
      'andromeda',
      'observable-universe',
    ]);
  });

  it('computes bounded normalized scene radii and camera far clips', () => {
    expect(cosmicLogRadius(COSMIC_MIN_AU, 100)).toBeCloseTo(1, 8);
    expect(cosmicLogRadius(COSMIC_MAX_AU, 100)).toBeCloseTo(100, 8);
    expect(cosmicLogRadius(100, 0)).toBe(0);
    expect(cosmicLogRadius(100, Number.NaN)).toBe(0);
    expect(suggestedCosmicCameraFar(10)).toBe(420);
    expect(suggestedCosmicCameraFar(200)).toBe(900);
  });

  it('formats AU, ly, kly, Mly, Gly and parsec equivalents cleanly', () => {
    expect(formatCosmicDistance(120, 'en').primary).toContain('AU');
    expect(formatCosmicDistance(120, 'en').parsec).toContain('pc');
    expect(formatCosmicDistance(4.2465 * LY_IN_AU, 'en').primary).toContain('ly');
    expect(formatCosmicDistance(26_670 * LY_IN_AU, 'en').primary).toContain('kly');
    expect(formatCosmicDistance(2_537_000 * LY_IN_AU, 'en').primary).toContain('Mly');
    expect(formatCosmicDistance(OBSERVABLE_UNIVERSE_GLY * 1e9 * LY_IN_AU, 'en').primary).toContain('46.5 Gly');
    expect(formatCosmicDistance(OBSERVABLE_UNIVERSE_GLY * 1e9 * LY_IN_AU, 'en').parsec).toContain('Gpc');
    expect(formatCosmicDistance(OBSERVABLE_UNIVERSE_GLY * 1e9 * LY_IN_AU, 'zh').primary).toBe('465 亿光年');
    expect(formatCosmicDistance(-5, 'en').primary).toContain('0 AU');
    expect(formatCosmicDistance(120, 'xx')).toEqual(formatCosmicDistance(120, 'en'));
  });

  it('provides localized strings for all 8 locales with no Han leakage and en fallback', () => {
    const en = cosmicLabels('en');
    expect(cosmicLabels('xx')).toEqual(en);

    for (const lang of LANGS) {
      const labels = cosmicLabels(lang);
      const strings = [
        labels.button,
        labels.title,
        labels.subtitle,
        labels.sliderLabel,
        labels.farHint,
        labels.scaleNote,
        labels.solarLimit,
        ...Object.values(labels.units),
        ...COSMIC_STOPS.flatMap((s) => [labels.stops[s.id].name, labels.stops[s.id].desc]),
      ];
      for (const s of strings) {
        expect(s.trim().length).toBeGreaterThan(0);
        expect(s).not.toContain('  ');
        expect(s).not.toContain('。 ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(HAN.test(s), `${lang}: unexpected Han in "${s}"`).toBe(false);
        }
      }
      if (lang !== 'en') {
        expect(labels.title).not.toBe(en.title);
        expect(labels.button).not.toBe(en.button);
        expect(labels.stops.heliopause.name).not.toBe(en.stops.heliopause.name);
        expect(labels.stops['observable-universe'].name).not.toBe(en.stops['observable-universe'].name);
      }
    }
  });

  it('converts exact JPL Horizons J2000 vectors cleanly between log and true 1:1 AU scales', () => {
    expect(OUTER_SOLAR_BANDS.kuiper.innerAU).toBe(30);
    expect(OUTER_SOLAR_BANDS.kuiper.outerAU).toBe(50);
    expect(OUTER_SOLAR_BANDS.heliopause.radiusAU).toBe(120);
    expect(OUTER_SOLAR_BANDS.oort.outerAU).toBe(OUTER_SOLAR_MAX_AU);

    const jwst = DEEP_SPACE_PROBES.find((p) => p.id === 'jwst')!;
    const nh = DEEP_SPACE_PROBES.find((p) => p.id === 'newhorizons')!;
    const voy2 = DEEP_SPACE_PROBES.find((p) => p.id === 'voyager2')!;
    const voy = DEEP_SPACE_PROBES.find((p) => p.id === 'voyager1')!;
    expect(jwst.radiusAU).toBeCloseTo(Math.hypot(jwst.vecAU.x, jwst.vecAU.y, jwst.vecAU.z), 3);
    expect(nh.radiusAU).toBeCloseTo(Math.hypot(nh.vecAU.x, nh.vecAU.y, nh.vecAU.z), 3);
    expect(voy2.radiusAU).toBeCloseTo(Math.hypot(voy2.vecAU.x, voy2.vecAU.y, voy2.vecAU.z), 3);
    expect(voy.radiusAU).toBeCloseTo(Math.hypot(voy.vecAU.x, voy.vecAU.y, voy.vecAU.z), 3);
    expect(nh.radiusAU).toBeGreaterThan(OUTER_SOLAR_BANDS.kuiper.outerAU);
    expect(voy2.radiusAU).toBeGreaterThan(OUTER_SOLAR_BANDS.heliopause.radiusAU);
    expect(voy2.vecAU.z).toBeLessThan(0);
    expect(voy.radiusAU).toBeGreaterThan(OUTER_SOLAR_BANDS.heliopause.radiusAU);

    // JWST sits ~0.011 AU anti-sunward from Earth at L2
    const earthJwstGap = Math.hypot(
      jwst.vecAU.x - EARTH_REF_J2000.x,
      jwst.vecAU.y - EARTH_REF_J2000.y,
      jwst.vecAU.z - EARTH_REF_J2000.z,
    );
    expect(earthJwstGap).toBeGreaterThan(0.008);
    expect(earthJwstGap).toBeLessThan(0.015);

    // Right-handed ecliptic -> Three.js Y-up preserves vector magnitude
    const up = j2000EclipticToSceneVec(voy.vecAU);
    expect(up).toEqual({ x: voy.vecAU.x, y: voy.vecAU.z, z: -voy.vecAU.y });
    expect(outerSolarScenePosition(voy.vecAU, 'true')).toEqual(up);
    const logPos = outerSolarScenePosition(voy.vecAU, 'log', 48);
    expect(Math.hypot(logPos.x, logPos.y, logPos.z)).toBeCloseTo(outerSolarSceneRadius(voy.radiusAU, 48), 5);
  });

  it('provides localized outer-solar labels for all 8 locales with dual-scale copy and zero Han leakage', () => {
    const en = outerSolarLabels('en');
    expect(outerSolarLabels('xx')).toEqual(en);

    for (const lang of LANGS) {
      const l = outerSolarLabels(lang);
      const strings = [
        l.sectionTitle,
        l.inspectModel,
        l.dragHint,
        l.noWebgl,
        l.scaleLog,
        l.scaleTrue,
        l.scaleTrueHint,
        l.earthRef,
        l.epochLabel,
        ...Object.values(l.targets),
        ...Object.values(l.descs),
      ];
      for (const s of strings) {
        expect(s.trim().length).toBeGreaterThan(0);
        expect(s).not.toContain('  ');
        expect(s).not.toContain('。 ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(HAN.test(s), `${lang}: unexpected Han in "${s}"`).toBe(false);
        }
      }
      if (lang !== 'en') {
        expect(l.sectionTitle).not.toBe(en.sectionTitle);
        expect(l.scaleLog).not.toBe(en.scaleLog);
        expect(l.scaleTrue).not.toBe(en.scaleTrue);
        expect(l.targets.heliopause).not.toBe(en.targets.heliopause);
      }
    }
  });

  it('maps real ICRS deep cosmic objects in both log and proportional modes across 8 locales', () => {
    expect(COSMIC_LAYERS).toEqual(['stars', 'milky-way', 'local-group', 'observable']);
    expect(COSMIC_DEEP_OBJECTS).toHaveLength(18);
    expect(COSMIC_LAYER_MAX_LY.stars).toBe(600);
    const v = icrsToSceneVec(90, 0, 10);
    expect(v.x).toBeCloseTo(0, 6);
    expect(v.y).toBeCloseTo(0, 6);
    expect(v.z).toBeCloseTo(-10, 6);

    const proxima = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'proxima')!;
    const betelgeuse = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'betelgeuse')!;
    const arcturus = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'arcturus')!;
    const sun = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'sun')!;
    const vega = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'vega')!;
    const sirius = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'sirius')!;
    const polaris = COSMIC_DEEP_OBJECTS.find((o) => o.id === 'polaris')!;
    expect(betelgeuse.distLy).toBeCloseTo(548, 0);
    expect(betelgeuse.distLy).toBeLessThan(COSMIC_LAYER_MAX_LY.stars);
    expect(proxima.tempK!).toBeLessThan(betelgeuse.tempK!);
    expect(betelgeuse.tempK!).toBeLessThan(arcturus.tempK!);
    expect(arcturus.tempK!).toBeLessThan(sun.tempK!);
    expect(sun.tempK!).toBeLessThan(vega.tempK!);
    expect(vega.tempK!).toBeLessThan(sirius.tempK!);
    expect(sirius.magV!).toBeLessThan(vega.magV!);
    expect(vega.magV!).toBeLessThan(polaris.magV!);
    for (const s of COSMIC_DEEP_OBJECTS.filter((o) => o.layer === 'stars')) {
      expect(s.tempK, `${s.id} tempK`).toBeGreaterThan(2500);
      expect(typeof s.magV, `${s.id} magV`).toBe('number');
    }
    const pProxTrue = cosmicLayerPosition(proxima, 'stars', 'true', 48);
    const pPolTrue = cosmicLayerPosition(polaris, 'stars', 'true', 48);
    expect(Math.hypot(pPolTrue.x, pPolTrue.y, pPolTrue.z)).toBeGreaterThan(Math.hypot(pProxTrue.x, pProxTrue.y, pProxTrue.z) * 50);
    const pProxLog = cosmicLayerPosition(proxima, 'stars', 'log', 48);
    expect(Math.hypot(pProxLog.x, pProxLog.y, pProxLog.z)).toBeGreaterThan(10);

    const en = cosmicDeepLabels('en');
    expect(cosmicDeepLabels('xx')).toEqual(en);
    for (const lang of LANGS) {
      const l = cosmicDeepLabels(lang);
      const strings = [
        l.title,
        l.scaleLog,
        l.scaleTrue,
        l.hintLog,
        l.hintTrue,
        l.noWebgl,
        ...Object.values(l.layers),
        ...Object.values(l.layerDescs),
        ...Object.values(l.objects),
        ...Object.values(l.telemetry),
        ...Object.values(l.facts),
      ];
      for (const s of strings) {
        expect(s.trim().length).toBeGreaterThan(0);
        expect(s).not.toContain('  ');
        expect(s).not.toContain('。 ');
        if (lang !== 'zh' && lang !== 'ja') {
          expect(HAN.test(s), `${lang}: unexpected Han in "${s}"`).toBe(false);
        }
      }
      if (lang !== 'en') {
        expect(l.title).not.toBe(en.title);
        expect(l.layers['milky-way']).not.toBe(en.layers['milky-way']);
        expect(l.layers.observable).not.toBe(en.layers.observable);
      }
    }
    expect(cosmicDeepLabels('zh').objects.cmb).toBe('CMB 视界');
    expect(cosmicDeepLabels('zh').objects.betelgeuse).toBe('参宿四');
    expect(cosmicDeepLabels('zh').layerDescs.observable).toContain('465 亿光年');
    expect(cosmicDeepLabels('zh').telemetry.microScaleNote).toContain('室女座');
    expect(cosmicDeepLabels('zh').telemetry.scaleLogPrefix).toBe('对数示意');
    expect(cosmicDeepLabels('en').telemetry.scaleLogPrefix).toBe('Log scale');
    expect(cosmicDeepLabels('en').facts.sirius).toContain('9,940 K');
    expect(cosmicDeepLabels('zh').facts.betelgeuse).toContain('3,600 K');
  });

  it('converts ICRS coordinates to accurate IAU Galactic (l, b) directions', () => {
    // North Galactic Pole -> b = +90 deg
    const ngp = icrsToGalacticDeg(192.85948, 27.12825);
    expect(ngp.bDeg).toBeCloseTo(90, 4);
    // Sgr A* (Galactic Center) -> l ~ 359.95 deg, b ~ -0.05 deg
    const sgra = icrsToGalacticDeg(266.417, -29.008);
    expect(sgra.lDeg).toBeGreaterThan(359.8);
    expect(sgra.bDeg).toBeCloseTo(-0.05, 1);
    // Andromeda M31 -> l ~ 121.2 deg, b ~ -21.6 deg
    const m31 = icrsToGalacticDeg(10.685, 41.269);
    expect(m31.lDeg).toBeCloseTo(121.2, 0);
    expect(m31.bDeg).toBeCloseTo(-21.6, 0);
  });
});
