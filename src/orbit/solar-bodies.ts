export const SOLAR_DAY_MS = 86_400_000;

export const SOLAR_BODIES = [
  { id: 'sun', zh: '太阳', en: 'Sun', radius: 695700, polar: 695700, days: 0, tilt: 7.25, color: 0xffc068, noteZh: '太阳系的中心恒星。近景展示的是光球表面，不是太阳内部。', noteEn: 'The central star. The close-up shows the photosphere, not the interior.' },
  { id: 'mercury', zh: '水星', en: 'Mercury', radius: 2440.53, polar: 2438.26, days: 87.969, tilt: .03, color: 0xb1a69c, noteZh: '最靠近太阳的行星，表面遍布撞击坑。', noteEn: 'The innermost planet, with a surface covered in impact craters.' },
  { id: 'venus', zh: '金星', en: 'Venus', radius: 6051.8, polar: 6051.8, days: 224.701, tilt: 177.36, color: 0xebc387, noteZh: '近景展示厚厚的云层，不是被云层遮住的地表。', noteEn: 'This model shows the thick clouds, not the hidden rocky surface.' },
  { id: 'earth', zh: '地球', en: 'Earth', radius: 6378.137, polar: 6356.752, days: 365.256, tilt: 23.44, color: 0x6ab6ff, noteZh: '蔚蓝的海洋覆盖大部分表面。切换到「地月系统」可看地球和月球的真实距离与比例。', noteEn: 'Oceans cover most of the surface. Open Earth–Moon for the true relative sizes and distance.' },
  { id: 'mars', zh: '火星', en: 'Mars', radius: 3396.19, polar: 3376.2, days: 686.98, tilt: 25.19, color: 0xe28669, noteZh: '富含氧化铁的尘埃让地表呈现红色。注意极冠与深色地形。', noteEn: 'Iron-rich dust gives the surface its red color. Look for the polar caps and dark terrain.' },
  { id: 'jupiter', zh: '木星', en: 'Jupiter', radius: 71492, polar: 66854, days: 4332.589, tilt: 3.13, color: 0xefb585, noteZh: '八大行星中最大。条纹和大红斑是云层与风暴，不是固体表面。', noteEn: 'The largest planet. Its bands and Great Red Spot are clouds and storms, not a solid surface.' },
  { id: 'saturn', zh: '土星', en: 'Saturn', radius: 60268, polar: 54364, days: 10759.22, tilt: 26.73, color: 0xf9d381, noteZh: '近景保留主环的相对尺寸，可以旋转到侧面看它有多薄。', noteEn: 'The principal rings retain their relative size; turn the model sideways to see how thin they are.' },
  { id: 'uranus', zh: '天王星', en: 'Uranus', radius: 25559, polar: 24973, days: 30688.5, tilt: 97.77, color: 0x92e0df, noteZh: '自转轴几乎横躺。甲烷吸收红光，云层呈蓝绿色。', noteEn: 'Its spin axis is tipped nearly sideways. Methane absorbs red light, giving the clouds a blue-green tint.' },
  { id: 'neptune', zh: '海王星', en: 'Neptune', radius: 24764, polar: 24341, days: 60182, tilt: 28.32, color: 0x78a2ef, noteZh: '八大行星中最外侧。近景是代表性的云层纹理，不显示实时天气。', noteEn: 'The outermost major planet. The texture represents cloud patterns, not live weather.' },
] as const;

export type SolarBody = typeof SOLAR_BODIES[number];
export type SolarId = SolarBody['id'];

export const SATURN_RING_INNER_KM = 66900;
export const SATURN_RING_OUTER_KM = 140220;
