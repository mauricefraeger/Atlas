export interface GridSystem {
  name: string;      // Name des Koordinatensystems (z.B. 'MGRS')
  code: string;      // Technischer Code (z.B. 'mgrs')
  interval: number;  // Grid-Linienabstand in Meter
}

export interface LegendItem {
    symbol: string;
    description: string;
    category: 'terrain' | 'infrastructure' | 'military';
    color?: string;
}

export interface LegendCategory {
    name: string;
    items: LegendItem[];
}

export interface MilitaryScale {
  value: string;     // Maßstab als String (z.B. '1:25000')
  ratio: number;     // Maßstabszahl (z.B. 25000)
  name: string;      // Anzeigename (z.B. 'Taktische Karte (1:25.000)')
}