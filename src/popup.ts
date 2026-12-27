interface Settings {
  clone: boolean;
  archive: boolean;
  raw: boolean;
  slug: boolean;
  stats: boolean;
}

const DEFAULTS: Settings = {
  clone: true,
  archive: true,
  raw: true,
  slug: true,
  stats: true
};

const KEYS: Array<keyof Settings> = ['clone', 'archive', 'raw', 'slug', 'stats'];
const api = (globalThis as any).browser ?? (globalThis as any).chrome;
const storage = api?.storage?.local;

function normalize(raw?: Partial<Settings> | null): Settings {
  return {
    clone: raw?.clone !== false,
    archive: raw?.archive !== false,
    raw: raw?.raw !== false,
    slug: raw?.slug !== false,
    stats: raw?.stats !== false
  };
}

async function load(): Promise<Settings> {
  if (!storage) return { ...DEFAULTS };
  try {
    const res = await storage.get('settings');
    return normalize(res?.settings);
  } catch {
    return { ...DEFAULTS };
  }
}

async function save(settings: Settings): Promise<void> {
  try {
    await storage?.set({ settings });
  } catch {}
}

async function init(): Promise<void> {
  const settings = await load();
  const inputs = KEYS
    .map((key) => document.getElementById(key) as HTMLInputElement | null)
    .filter((input): input is HTMLInputElement => input !== null);

  for (const input of inputs) {
    input.checked = settings[input.id as keyof Settings];
    input.addEventListener('change', () => {
      for (const item of inputs) settings[item.id as keyof Settings] = item.checked;
      void save(settings);
    });
  }
}

void init();
