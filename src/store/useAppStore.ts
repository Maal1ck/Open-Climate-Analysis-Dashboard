import { create } from 'zustand';
import { Location, DATASET_PALETTE } from '../services/nasaPower';
import { Lang } from '../lib/i18n';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface Dataset {
  id: string;
  name: string;
  location: Location;
  bbox?: [number, number, number, number] | null;
  isPolygon?: boolean;
  variables: string[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  fetchedData?: {
    time: string[];
    variables: Record<string, (number | null)[]>;
  };
  isLoading?: boolean;
  error?: string;
  color: string;
}

export interface DraftState {
  name: string;
  location: Location | null;
  bbox: [number, number, number, number] | null;
  isPolygon: boolean;
  startDate: string;
  endDate: string;
  variables: string[];
  customGeoJSON: any;
  geojsonFeatures: any[];
  selectedColumn: string;
}

interface AppState {
  datasets: Dataset[];
  addDataset: (dataset: Omit<Dataset, 'id' | 'color'> & { color?: string }) => string;
  updateDataset: (id: string, partial: Partial<Dataset>) => void;
  removeDataset: (id: string) => void;
  clearDatasets: () => void;
  setDatasets: (datasets: Dataset[]) => void;

  activeDatasetId: string | null;
  setActiveDatasetId: (id: string | null) => void;

  draft: DraftState;
  updateDraft: (updates: Partial<DraftState>) => void;

  lang: Lang;
  setLang: (lang: Lang) => void;

  theme: 'light' | 'dark';
  toggleTheme: () => void;

  toasts: ToastItem[];
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;

  exportModalOpen: boolean;
  setExportModalOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  datasets: [],
  activeDatasetId: null,
  addDataset: (dataset) => {
    const id = crypto.randomUUID();
    set((state) => {
      const color = dataset.color || DATASET_PALETTE[state.datasets.length % DATASET_PALETTE.length];
      return {
        datasets: [...state.datasets, { ...dataset, id, color }],
        activeDatasetId: id,
      };
    });
    return id;
  },
  updateDataset: (id, partial) =>
    set((state) => ({
      datasets: state.datasets.map((ds) => (ds.id === id ? { ...ds, ...partial } : ds)),
    })),
  removeDataset: (id) =>
    set((state) => ({
      datasets: state.datasets.filter((ds) => ds.id !== id),
      activeDatasetId: state.activeDatasetId === id ? null : state.activeDatasetId,
    })),
  clearDatasets: () => set({ datasets: [], activeDatasetId: null }),
  setDatasets: (datasets) =>
    set({
      datasets: datasets.map((d, i) => ({
        ...d,
        color: d.color || DATASET_PALETTE[i % DATASET_PALETTE.length],
      })),
      activeDatasetId: datasets[0]?.id ?? null,
    }),
  setActiveDatasetId: (id) => set({ activeDatasetId: id }),

  draft: {
    name: 'Station 1',
    location: null,
    bbox: null,
    isPolygon: false,
    startDate: '2015-01-01',
    endDate: '2024-12-31',
    variables: ['T2M', 'T2M_MAX', 'T2M_MIN', 'PRECTOTCORR', 'RH2M', 'ALLSKY_SFC_SW_DWN', 'WS10M'],
    customGeoJSON: null,
    geojsonFeatures: [],
    selectedColumn: '',
  },
  updateDraft: (updates) =>
    set((state) => ({
      draft: { ...state.draft, ...updates },
    })),

  lang: 'fr',
  setLang: (lang) => set({ lang }),

  theme: 'light',
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'light' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      return { theme: next };
    }),

  toasts: [],
  pushToast: (type, message) => {
    const id = crypto.randomUUID();
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id, type, message }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  exportModalOpen: false,
  setExportModalOpen: (open) => set({ exportModalOpen: open }),
}));
