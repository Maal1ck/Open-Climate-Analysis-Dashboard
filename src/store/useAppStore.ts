import { create } from 'zustand';
import { Location } from '../services/nasaPower';

export interface Dataset {
  id: string; // internal UUID for the app state
  name: string;
  location: Location;
  bbox?: [number, number, number, number] | null;
  isPolygon?: boolean;
  variables: string[]; // e.g. 'temperature_2m_max'
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  fetchedData?: {
    time: string[];
    variables: Record<string, number[]>;
  };
  isLoading?: boolean;
  error?: string;
  color?: string; // used for chart tracking
}

interface DraftState {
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
  addDataset: (dataset: Omit<Dataset, 'id'>) => void;
  updateDataset: (id: string, partial: Partial<Dataset>) => void;
  removeDataset: (id: string) => void;
  setDatasets: (datasets: Dataset[]) => void;
  
  // Selection
  activeDatasetId: string | null;
  setActiveDatasetId: (id: string | null) => void;

  draft: DraftState;
  updateDraft: (updates: Partial<DraftState>) => void;
}

export const useAppStore = create<AppState>((set) => ({
  datasets: [],
  activeDatasetId: null,
  addDataset: (dataset) => set((state) => {
    const id = crypto.randomUUID();
    return {
      datasets: [...state.datasets, { ...dataset, id }],
      activeDatasetId: id,
    };
  }),
  updateDataset: (id, partial) => set((state) => ({
    datasets: state.datasets.map(ds => ds.id === id ? { ...ds, ...partial } : ds)
  })),
  removeDataset: (id) => set((state) => ({
    datasets: state.datasets.filter(ds => ds.id !== id),
    activeDatasetId: state.activeDatasetId === id ? null : state.activeDatasetId
  })),
  setDatasets: (datasets) => set({ datasets }),
  setActiveDatasetId: (id) => set({ activeDatasetId: id }),

  draft: {
    name: 'New Dataset',
    location: null,
    bbox: null,
    isPolygon: false,
    startDate: '2023-01-01', // defaults can be overwritten
    endDate: '2024-01-01',
    variables: ['T2M', 'PRECTOTCORR'],
    customGeoJSON: null,
    geojsonFeatures: [],
    selectedColumn: '',
  },
  updateDraft: (updates) => set((state) => ({
    draft: { ...state.draft, ...updates }
  })),
}));
