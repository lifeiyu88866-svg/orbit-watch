import { sanitizeWatchlist } from './watchlist';

const PREFS_VERSION = 1;

export interface ExportedPrefs {
  app: 'orbit-watch';
  version: typeof PREFS_VERSION;
  watchlist: number[];
  pinned: number[];
  coords: { lat: number; lon: number; heightM: number } | null;
  visibleOnly: boolean;
  theme: 'glass' | 'solid';
}

export function serializePrefs(prefs: Omit<ExportedPrefs, 'app' | 'version'>): string {
  return JSON.stringify({ app: 'orbit-watch', version: PREFS_VERSION, ...prefs }, null, 2) + '\n';
}

/** Parse an exported prefs file; returns null for anything unrecognized. */
export function parsePrefs(text: string, onError?: (reason: 'file' | 'version') => void): ExportedPrefs | null {
  let doc: Partial<ExportedPrefs> | null;
  try {
    doc = JSON.parse(text);
  } catch {
    doc = null;
  }
  if (doc?.app !== 'orbit-watch') {
    onError?.('file');
    return null;
  }
  // Only legacy files may omit the version. Never normalize a different format as v1.
  if (Object.hasOwn(doc, 'version') && doc.version !== PREFS_VERSION) {
    onError?.('version');
    return null;
  }
  const coords = doc.coords
    && Number.isFinite(doc.coords.lat) && Math.abs(doc.coords.lat) <= 90
    && Number.isFinite(doc.coords.lon) && Math.abs(doc.coords.lon) <= 180
    ? { lat: doc.coords.lat, lon: doc.coords.lon, heightM: Number.isFinite(doc.coords.heightM) ? doc.coords.heightM : 0 }
    : null;
  return {
    app: 'orbit-watch',
    version: PREFS_VERSION,
    watchlist: sanitizeWatchlist(doc.watchlist),
    pinned: sanitizeWatchlist(doc.pinned).slice(-4),
    coords,
    visibleOnly: doc.visibleOnly === true,
    theme: doc.theme === 'solid' ? 'solid' : 'glass',
  };
}

const PREFS_ERRORS: Record<'file' | 'version' | 'read', Record<string, string>> = {
  version: {
    en: 'Import failed: invalid or unsupported settings version.',
    zh: '导入失败：设置文件版本无效或不受支持。',
    ja: 'インポートに失敗しました：設定ファイルのバージョンが無効か未対応です。',
    ko: '가져오기 실패: 설정 파일 버전이 잘못되었거나 지원되지 않습니다.',
    ru: 'Ошибка импорта: неверная или неподдерживаемая версия файла настроек.',
    es: 'Error de importación: versión del archivo de ajustes no válida o no compatible.',
    pt: 'Falha na importação: versão do arquivo de configurações inválida ou incompatível.',
    fr: 'Échec de l’importation : version du fichier de paramètres invalide ou non prise en charge.',
  },
  read: {
    en: 'Import failed: could not read the settings file.',
    zh: '导入失败：无法读取设置文件。',
    ja: 'インポートに失敗しました：設定ファイルを読み込めませんでした。',
    ko: '가져오기 실패: 설정 파일을 읽을 수 없습니다.',
    ru: 'Ошибка импорта: не удалось прочитать файл настроек.',
    es: 'Error de importación: no se pudo leer el archivo de ajustes.',
    pt: 'Falha na importação: não foi possível ler o arquivo de configurações.',
    fr: 'Échec de l’importation : impossible de lire le fichier de paramètres.',
  },
  file: {
    en: 'Import failed: not an ORBIT WATCH settings file.',
    zh: '导入失败：不是 ORBIT WATCH 设置文件。',
    ja: 'インポートに失敗しました：ORBIT WATCH の設定ファイルではありません。',
    ko: '가져오기 실패: ORBIT WATCH 설정 파일이 아닙니다.',
    ru: 'Ошибка импорта: это не файл настроек ORBIT WATCH.',
    es: 'Error de importación: no es un archivo de ajustes de ORBIT WATCH.',
    pt: 'Falha na importação: não é um arquivo de configurações do ORBIT WATCH.',
    fr: 'Échec de l’importation : ce n’est pas un fichier de paramètres ORBIT WATCH.',
  },
};

export function formatPrefsError(reason: 'file' | 'version' | 'read', lang: string): string {
  const table = PREFS_ERRORS[reason];
  return table[lang] ?? table.en;
}
