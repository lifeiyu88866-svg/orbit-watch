export interface ModelInfo {
  id: string;
  en: string;
  zh: string;
  kind: 'reference' | 'representative' | 'planet' | 'deep-space';
  /** Physical metres per glTF unit; planets are stored normalized for orbit rendering. */
  metresPerUnit: number;
}

export const MODELS = [
  { id: 'iss', en: 'International Space Station', zh: '国际空间站', kind: 'reference', metresPerUnit: 1 },
  { id: 'tiangong', en: 'Tiangong', zh: '中国空间站 · 天宫', kind: 'reference', metresPerUnit: 1 },
  { id: 'hubble', en: 'Hubble Space Telescope', zh: '哈勃空间望远镜', kind: 'reference', metresPerUnit: 1 },
  { id: 'earth', en: 'Earth', zh: '地球', kind: 'planet', metresPerUnit: 6_378_137 },
  { id: 'moon', en: 'Moon', zh: '月球', kind: 'planet', metresPerUnit: 6_378_137 },
  { id: 'starlink', en: 'Starlink · V2 Mini example', zh: '星链 · V2 Mini 示例', kind: 'representative', metresPerUnit: 1 },
  { id: 'navsat', en: 'Navigation satellite', zh: '导航卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'comsat', en: 'Communications satellite', zh: '通信卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'weather', en: 'Weather satellite', zh: '气象卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'eo', en: 'Earth observation satellite', zh: '对地观测卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'rocket', en: 'Inactive civil upper stage', zh: '退役民用上面级', kind: 'representative', metresPerUnit: 1 },
  { id: 'cubesat', en: '3U CubeSat example', zh: '3U 立方星示例', kind: 'representative', metresPerUnit: 1 },
  { id: 'relay', en: 'Data relay satellite', zh: '数据中继卫星', kind: 'representative', metresPerUnit: 1 },
  { id: 'jwst', en: 'James Webb Space Telescope', zh: '詹姆斯·韦布空间望远镜', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'voyager1', en: 'Voyager 1', zh: '旅行者 1 号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'cassini', en: 'Cassini-Huygens', zh: '卡西尼-惠更斯号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'parker', en: 'Parker Solar Probe', zh: '帕克太阳探测器', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'juno', en: 'Juno', zh: '朱诺号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'osirisrex', en: 'OSIRIS-REx', zh: '奥西里斯-雷克斯号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'perseverance', en: 'Perseverance Mars Rover', zh: '毅力号火星车', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'ingenuity', en: 'Ingenuity Mars Helicopter', zh: '机智号火星直升机', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'rosetta', en: 'Rosetta (Comet 67P)', zh: '罗塞塔号（67P 彗星）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'insight', en: 'InSight Mars Lander', zh: '洞察号火星着陆器', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'chandra', en: 'Chandra X-ray Observatory', zh: '钱德拉 X 射线天文台', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'dawn', en: 'Dawn (Vesta & Ceres)', zh: '黎明号（灶神星与谷神星）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'messenger', en: 'MESSENGER (Mercury)', zh: '信使号（水星探测器）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'magellan', en: 'Magellan (Venus)', zh: '麦哲伦号（金星探测器）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'pioneer10', en: 'Pioneer 10', zh: '先驱者 10 号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'kepler', en: 'Kepler Space Telescope', zh: '开普勒空间望远镜', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'lro', en: 'Lunar Reconnaissance Orbiter', zh: '月球勘测轨道器', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'stardust', en: 'Stardust (Comet Wild 2)', zh: '星尘号（维尔特 2 号彗星）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'ds1', en: 'Deep Space 1', zh: '深空一号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'odyssey', en: 'Mars Odyssey', zh: '火星奥德赛号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'ulysses', en: 'Ulysses', zh: '尤利西斯号', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'mgs', en: 'Mars Global Surveyor', zh: '火星全球勘测者', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'clementine', en: 'Clementine (Moon)', zh: '克莱门汀号（月球探测器）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'near', en: 'NEAR Shoemaker', zh: '舒梅克近地小行星探测器', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'themis', en: 'THEMIS (Magnetosphere)', zh: '西弥斯号（磁层探测器）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'ibex', en: 'IBEX (Heliosphere)', zh: '星际边界探测器（IBEX）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'cluster2', en: 'Cluster II (Magnetosphere)', zh: '星簇二号（Cluster II）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'maven', en: 'MAVEN (Mars)', zh: '马文号（火星大气探测）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'sentinel6', en: 'Sentinel-6 (Ocean Altimetry)', zh: '哨兵 6 号（海洋测高）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'cloudsat', en: 'CloudSat (Cloud Radar)', zh: '云卫星（CloudSat）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'aquarius', en: 'Aquarius (Ocean Salinity)', zh: '宝瓶座号（海洋盐度）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'gateway', en: 'Lunar Gateway', zh: '月球门户空间站（Gateway）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'icesat2', en: 'ICESat-2 (Laser Altimeter)', zh: '冰云陆地高程卫星 2 号（ICESat-2）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'apollo-soyuz', en: 'Apollo-Soyuz (ASTP)', zh: '阿波罗-联盟对接构型（ASTP）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'dsn70', en: 'DSN 70 m Antenna', zh: '深空网 70 米射电天线', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'mro', en: 'Mars Reconnaissance Orbiter (MRO)', zh: '火星勘测轨道器（MRO）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'gemini', en: 'Project Gemini Spacecraft', zh: '双子座飞船（Gemini）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'quikscat', en: 'QuikSCAT (Ocean Winds)', zh: '快散卫星（QuikSCAT）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'tess', en: 'TESS (Exoplanet Hunter)', zh: '凌日系外行星巡天卫星（TESS）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'aqua', en: 'Aqua (EOS PM-1)', zh: '阿卡号（Aqua 水循环卫星）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'aura', en: 'Aura (EOS CH-1)', zh: '奥拉号（Aura 大气化学卫星）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'tdrs', en: 'TDRS (Data Relay Satellite)', zh: '跟踪与数据中继卫星（TDRS）', kind: 'deep-space', metresPerUnit: 1 },
  { id: 'landsat45', en: 'Landsat 4/5 (Earth Observation)', zh: '陆地卫星 4/5 号（Landsat）', kind: 'deep-space', metresPerUnit: 1 },
] as const satisfies readonly ModelInfo[];

export type ModelId = typeof MODELS[number]['id'];
